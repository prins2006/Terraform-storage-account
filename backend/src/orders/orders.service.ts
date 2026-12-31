import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { CLOUD_IDENTITY_PROVIDER, OBJECT_STORAGE_PROVIDER } from '../cloud/cloud.constants';
import type { CloudIdentityProvider } from '../cloud/interfaces/cloud-identity.interface';
import type { ObjectStorageProvider } from '../cloud/interfaces/object-storage.interface';
import type { AppConfig } from '../config/env.config';
import { PrismaService } from '../prisma/prisma.service';
import type { CheckoutDto } from './orders.dto';

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly configService: ConfigService<AppConfig, true>,
    @Inject(OBJECT_STORAGE_PROVIDER)
    private readonly storageProvider: ObjectStorageProvider,
    @Inject(CLOUD_IDENTITY_PROVIDER)
    private readonly identityProvider: CloudIdentityProvider,
  ) {}

  private async resolveActorArn(): Promise<string> {
    try {
      const id = await this.identityProvider.getCallerIdentity();
      return id.arnOrResourceId;
    } catch {
      return 'unresolved-identity';
    }
  }

  async findAll(sessionId: string, userId?: string) {
    return this.prisma.order.findMany({
      where: userId ? { OR: [{ userId }, { sessionId }] } : { sessionId },
      orderBy: { createdAt: 'desc' },
      include: { items: true },
    });
  }

  private async reserveStockViaCatalogService(
    items: Array<{ productId: string; quantity: number }>,
  ): Promise<void> {
    const catalogUrl = this.configService.get('catalogServiceUrl', { infer: true });
    const res = await fetch(`${catalogUrl}/api/v1/internal/products/reserve-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });

    if (!res.ok) {
      const text = await res.text();
      let message = `Catalog service stock reservation failed (${res.status})`;
      try {
        const parsed = JSON.parse(text);
        if (parsed.message) message = parsed.message;
      } catch {
        // keep default
      }
      throw new BadRequestException(message);
    }
  }

  async checkout(sessionId: string, dto: CheckoutDto, userId?: string, username?: string) {
    const cartItems = await this.prisma.cartItem.findMany({
      where: { sessionId },
      include: { product: true },
    });

    if (cartItems.length === 0) {
      throw new BadRequestException('Your cart is empty');
    }

    // Inter-service HTTP call from orders-service -> catalog-service
    await this.reserveStockViaCatalogService(
      cartItems.map((ci) => ({ productId: ci.productId, quantity: ci.quantity })),
    );

    const subtotalCents = cartItems.reduce(
      (sum, item) => sum + item.product.priceUsdCents * item.quantity,
      0,
    );
    const shippingCents = subtotalCents >= 7500 ? 0 : 899;
    const totalCents = subtotalCents + shippingCents;
    const orderNumber = `OB-${new Date().getFullYear()}-${randomUUID().slice(0, 6).toUpperCase()}`;
    const actor = await this.resolveActorArn();
    const receiptKey = `receipts/${orderNumber}.json`;

    const order = await this.prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          orderNumber,
          sessionId,
          userId: userId || null,
          email: dto.email,
          shippingAddress: dto.shippingAddress,
          city: dto.city,
          state: dto.state,
          zipCode: dto.zipCode,
          country: dto.country,
          currency: dto.currency || 'USD',
          subtotalCents,
          shippingCents,
          totalCents,
          status: 'CONFIRMED',
          receiptObjectKey: receiptKey,
          processedByIamArn: actor,
          items: {
            create: cartItems.map((ci) => ({
              productId: ci.productId,
              productName: ci.product.name,
              unitPriceCents: ci.product.priceUsdCents,
              quantity: ci.quantity,
            })),
          },
        },
        include: { items: true },
      });

      await tx.cartItem.deleteMany({ where: { sessionId } });
      return created;
    });

    const receiptPayload = JSON.stringify(
      {
        orderNumber: order.orderNumber,
        createdAt: order.createdAt,
        username: username || 'guest',
        email: order.email,
        shipping: {
          address: order.shippingAddress,
          city: order.city,
          state: order.state,
          zipCode: order.zipCode,
          country: order.country,
        },
        currency: order.currency,
        subtotalUsdCents: order.subtotalCents,
        shippingUsdCents: order.shippingCents,
        totalUsdCents: order.totalCents,
        processedByService: this.configService.get('serviceName', { infer: true }),
        processedByIamArn: actor,
        items: order.items,
      },
      null,
      2,
    );

    await this.storageProvider.putObject({
      key: receiptKey,
      body: Buffer.from(receiptPayload, 'utf8'),
      contentType: 'application/json',
      metadata: { orderNumber, processedBy: actor },
    });

    await this.auditService.record({
      action: 'ORDER_PLACED',
      resourceType: 'Order',
      resourceId: order.id,
      actorIdentity: actor,
      metadata: {
        orderNumber: order.orderNumber,
        username: username || 'guest',
        itemCount: order.items.length,
        totalUsdCents: order.totalCents,
        receiptObjectKey: receiptKey,
        service: 'orders-service',
      },
    });

    this.logger.log(
      `Processed order ${order.orderNumber} via catalog-service + object-storage receipt ${receiptKey}`,
    );
    return order;
  }

  async getReceiptDownload(orderId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order || !order.receiptObjectKey) {
      throw new NotFoundException(`Receipt for order ${orderId} not found`);
    }
    const obj = await this.storageProvider.getObject(order.receiptObjectKey);
    return { order, ...obj };
  }

  async getReceiptPresignedUrl(orderId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order || !order.receiptObjectKey) {
      throw new NotFoundException(`Receipt for order ${orderId} not found`);
    }
    const url = await this.storageProvider.getSignedDownloadUrl(order.receiptObjectKey, 300);
    return {
      orderNumber: order.orderNumber,
      objectKey: order.receiptObjectKey,
      expiresInSeconds: 300,
      url,
    };
  }

  async remove(orderId: string, sessionId: string, userId?: string, role?: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }

    const isOwner =
      order.sessionId === sessionId || (Boolean(userId) && order.userId === userId);
    if (!isOwner && role !== 'admin') {
      throw new BadRequestException('You do not have permission to delete this order');
    }

    if (order.receiptObjectKey) {
      try {
        await this.storageProvider.deleteObject(order.receiptObjectKey);
      } catch (err) {
        this.logger.warn(
          `Could not delete object-storage receipt ${order.receiptObjectKey}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    await this.prisma.order.delete({ where: { id: orderId } });

    const actor = await this.resolveActorArn();
    await this.auditService.record({
      action: 'ORDER_DELETED',
      resourceType: 'Order',
      resourceId: orderId,
      actorIdentity: actor,
      metadata: {
        orderNumber: order.orderNumber,
        receiptObjectKey: order.receiptObjectKey,
        service: 'orders-service',
      },
    });

    return { deleted: true, id: orderId, orderNumber: order.orderNumber };
  }
}
