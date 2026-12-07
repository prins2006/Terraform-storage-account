import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { AuditService } from '../audit/audit.service';
import { CLOUD_IDENTITY_PROVIDER, OBJECT_STORAGE_PROVIDER } from '../cloud/cloud.constants';
import type { CloudIdentityProvider } from '../cloud/interfaces/cloud-identity.interface';
import type { ObjectStorageProvider } from '../cloud/interfaces/object-storage.interface';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateProductDto } from './catalog.dto';

export interface CurrencyRate {
  code: string;
  symbol: string;
  rateFromUsd: number;
  label: string;
}

export const SUPPORTED_CURRENCIES: CurrencyRate[] = [
  { code: 'USD', symbol: '$', rateFromUsd: 1, label: 'USD ($)' },
  { code: 'EUR', symbol: '€', rateFromUsd: 0.92, label: 'EUR (€)' },
  { code: 'GBP', symbol: '£', rateFromUsd: 0.79, label: 'GBP (£)' },
  { code: 'INR', symbol: '₹', rateFromUsd: 84.5, label: 'INR (₹)' },
  { code: 'CAD', symbol: 'CA$', rateFromUsd: 1.39, label: 'CAD (CA$)' },
  { code: 'JPY', symbol: '¥', rateFromUsd: 151.0, label: 'JPY (¥)' },
];

@Injectable()
export class CatalogService implements OnModuleInit {
  private readonly logger = new Logger(CatalogService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(OBJECT_STORAGE_PROVIDER)
    private readonly storageProvider: ObjectStorageProvider,
    @Inject(CLOUD_IDENTITY_PROVIDER)
    private readonly identityProvider: CloudIdentityProvider,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.syncSeededProductImagesToStorage();
  }

  private async syncSeededProductImagesToStorage(): Promise<void> {
    const assetsDir = path.resolve(process.cwd(), 'assets', 'products');
    try {
      await this.storageProvider.ensureBucketExists();
      const existing = await this.storageProvider.listObjects('products/');
      const existingKeys = new Set(existing.map((o) => o.key));

      const files = await fs.readdir(assetsDir);
      let uploaded = 0;
      for (const file of files) {
        if (!file.endsWith('.jpg') && !file.endsWith('.png')) continue;
        const key = `products/${file}`;
        if (existingKeys.has(key)) continue;

        const body = await fs.readFile(path.join(assetsDir, file));
        await this.storageProvider.putObject({
          key,
          body,
          contentType: file.endsWith('.png') ? 'image/png' : 'image/jpeg',
          metadata: { source: 'online-boutique-seed' },
        });
        uploaded += 1;
      }

      if (uploaded > 0) {
        this.logger.log(`Synced ${uploaded} Online Boutique product image(s) to object storage`);
      }
    } catch (error) {
      this.logger.warn(
        `Could not pre-sync product images to object storage: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async resolveActorArn(): Promise<string> {
    try {
      const id = await this.identityProvider.getCallerIdentity();
      return id.arnOrResourceId;
    } catch {
      return 'unresolved-identity';
    }
  }

  getCurrencies(): CurrencyRate[] {
    return SUPPORTED_CURRENCIES;
  }

  async getCategories(): Promise<string[]> {
    const defaults = [
      'accessories',
      'clothing',
      'tops',
      'footwear',
      'hair',
      'beauty',
      'decor',
      'home',
      'kitchen',
    ];
    const rows = await this.prisma.product.findMany({ select: { categories: true } });
    const set = new Set<string>(defaults);
    rows.forEach((r) => r.categories.forEach((c) => set.add(c.toLowerCase())));
    return Array.from(set).sort();
  }

  async reserveStock(items: Array<{ productId: string; quantity: number }>) {
    return this.prisma.$transaction(async (tx) => {
      for (const item of items) {
        const product = await tx.product.findUnique({ where: { id: item.productId } });
        if (!product) {
          throw new NotFoundException(`Product ${item.productId} not found`);
        }
        if (product.stockCount < item.quantity) {
          throw new BadRequestException(
            `Insufficient stock for "${product.name}" (available: ${product.stockCount}, requested: ${item.quantity})`,
          );
        }
        await tx.product.update({
          where: { id: item.productId },
          data: { stockCount: { decrement: item.quantity } },
        });
      }
      return { reserved: true, count: items.length };
    });
  }

  async findAll(query?: string, category?: string) {
    const products = await this.prisma.product.findMany({
      orderBy: { createdAt: 'asc' },
    });

    return products.filter((p) => {
      if (category && category !== 'all' && !p.categories.includes(category.toLowerCase())) {
        return false;
      }
      if (query) {
        const q = query.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.categories.some((c) => c.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) {
      throw new NotFoundException(`Product ${id} not found`);
    }
    const related = await this.prisma.product.findMany({
      where: { id: { not: id } },
      take: 4,
      orderBy: { createdAt: 'asc' },
    });
    return { product, recommendations: related };
  }

  async create(dto: CreateProductDto, imageFile?: Express.Multer.File) {
    if (!imageFile) {
      throw new BadRequestException('Product image ("image") is required');
    }

    const sanitizedName = imageFile.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectKey = `products/${Date.now()}-${randomUUID().slice(0, 8)}-${sanitizedName}`;
    const actor = await this.resolveActorArn();

    await this.storageProvider.putObject({
      key: objectKey,
      body: imageFile.buffer,
      contentType: imageFile.mimetype || 'image/jpeg',
      metadata: {
        uploadedBy: actor,
        productName: dto.name,
      },
    });

    const sku = (dto.sku || `OB-${randomUUID().slice(0, 8)}`).toUpperCase();
    const product = await this.prisma.product.create({
      data: {
        sku,
        name: dto.name,
        description: dto.description,
        pictureKey: objectKey,
        priceUsdCents: dto.priceUsdCents,
        categories: dto.categories.length > 0 ? dto.categories : ['accessories'],
        stockCount: dto.stockCount ?? 50,
      },
    });

    await this.auditService.record({
      action: 'PRODUCT_CREATED',
      resourceType: 'Product',
      resourceId: product.id,
      actorIdentity: actor,
      metadata: {
        sku: product.sku,
        name: product.name,
        pictureKey: objectKey,
        priceUsdCents: product.priceUsdCents,
      },
    });

    return product;
  }

  async remove(id: string) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) {
      throw new NotFoundException(`Product ${id} not found`);
    }
    const actor = await this.resolveActorArn();
    await this.prisma.product.delete({ where: { id } });

    await this.auditService.record({
      action: 'PRODUCT_DELETED',
      resourceType: 'Product',
      resourceId: id,
      actorIdentity: actor,
      metadata: { sku: product.sku, name: product.name },
    });

    return { deleted: true, id };
  }
}
