import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  async getCart(sessionId: string) {
    const items = await this.prisma.cartItem.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'asc' },
      include: { product: true },
    });

    const subtotalUsdCents = items.reduce(
      (sum, item) => sum + item.product.priceUsdCents * item.quantity,
      0,
    );
    const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
    // Free shipping over $75.00 USD, otherwise $8.99 flat
    const shippingUsdCents =
      items.length === 0 ? 0 : subtotalUsdCents >= 7500 ? 0 : 899;

    return {
      sessionId,
      items,
      totalCount,
      subtotalUsdCents,
      shippingUsdCents,
      totalUsdCents: subtotalUsdCents + shippingUsdCents,
    };
  }

  async addItem(sessionId: string, productId: string, quantity: number) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) {
      throw new NotFoundException(`Product ${productId} not found`);
    }

    await this.prisma.cartItem.upsert({
      where: { sessionId_productId: { sessionId, productId } },
      update: { quantity: { increment: quantity } },
      create: { sessionId, productId, quantity },
    });

    return this.getCart(sessionId);
  }

  async updateQuantity(sessionId: string, productId: string, quantity: number) {
    if (quantity <= 0) {
      await this.prisma.cartItem.deleteMany({
        where: { sessionId, productId },
      });
    } else {
      const existing = await this.prisma.cartItem.findUnique({
        where: { sessionId_productId: { sessionId, productId } },
      });
      if (!existing) {
        throw new NotFoundException('Cart item not found');
      }
      await this.prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity },
      });
    }

    return this.getCart(sessionId);
  }

  async clearCart(sessionId: string) {
    await this.prisma.cartItem.deleteMany({ where: { sessionId } });
    return this.getCart(sessionId);
  }
}
