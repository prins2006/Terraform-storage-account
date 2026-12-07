import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { type AuthenticatedRequest, OptionalJwtAuthGuard } from '../auth/auth.guard';
import { extractSessionId } from '../cart/cart.dto';
import { CheckoutDto } from './orders.dto';
import { OrdersService } from './orders.service';

@Controller('api/v1/orders')
@UseGuards(OptionalJwtAuthGuard)
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  list(@Headers('x-session-id') sessionHeader: string | undefined, @Req() req: AuthenticatedRequest) {
    return this.ordersService.findAll(extractSessionId(sessionHeader), req.user?.sub);
  }

  @Post()
  checkout(
    @Headers('x-session-id') sessionHeader: string | undefined,
    @Req() req: AuthenticatedRequest,
    @Body() dto: CheckoutDto,
  ) {
    return this.ordersService.checkout(
      extractSessionId(sessionHeader),
      dto,
      req.user?.sub,
      req.user?.username,
    );
  }

  @Get(':id/receipt')
  async downloadReceipt(@Param('id') id: string, @Res() res: Response) {
    const { order, body, contentType } = await this.ordersService.getReceiptDownload(id);
    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${order.orderNumber}-receipt.json"`,
    );
    res.send(body);
  }

  @Get(':id/receipt/presign')
  presignReceipt(@Param('id') id: string) {
    return this.ordersService.getReceiptPresignedUrl(id);
  }

  @Delete(':id')
  remove(
    @Param('id') id: string,
    @Headers('x-session-id') sessionHeader: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.ordersService.remove(
      id,
      extractSessionId(sessionHeader),
      req.user?.sub,
      req.user?.role,
    );
  }
}
