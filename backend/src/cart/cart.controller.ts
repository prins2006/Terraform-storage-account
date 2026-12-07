import { Body, Controller, Delete, Get, Headers, Param, Patch, Post } from '@nestjs/common';
import { AddToCartDto, extractSessionId, UpdateCartItemDto } from './cart.dto';
import { CartService } from './cart.service';

@Controller('api/v1/cart')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  getCart(@Headers('x-session-id') sessionHeader?: string) {
    return this.cartService.getCart(extractSessionId(sessionHeader));
  }

  @Post('items')
  addItem(
    @Headers('x-session-id') sessionHeader: string | undefined,
    @Body() dto: AddToCartDto,
  ) {
    return this.cartService.addItem(
      extractSessionId(sessionHeader),
      dto.productId,
      dto.quantity,
    );
  }

  @Patch('items/:productId')
  updateItem(
    @Headers('x-session-id') sessionHeader: string | undefined,
    @Param('productId') productId: string,
    @Body() dto: UpdateCartItemDto,
  ) {
    return this.cartService.updateQuantity(
      extractSessionId(sessionHeader),
      productId,
      dto.quantity,
    );
  }

  @Delete('items/:productId')
  removeItem(
    @Headers('x-session-id') sessionHeader: string | undefined,
    @Param('productId') productId: string,
  ) {
    return this.cartService.updateQuantity(extractSessionId(sessionHeader), productId, 0);
  }

  @Delete()
  clearCart(@Headers('x-session-id') sessionHeader?: string) {
    return this.cartService.clearCart(extractSessionId(sessionHeader));
  }
}
