import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard, Roles } from '../auth/auth.guard';
import { CreateProductDto } from './catalog.dto';
import { CatalogService } from './catalog.service';

@Controller('api/v1')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('currencies')
  listCurrencies() {
    return this.catalogService.getCurrencies();
  }

  @Get('categories')
  listCategories() {
    return this.catalogService.getCategories();
  }

  @Get('products')
  listProducts(@Query('q') q?: string, @Query('category') category?: string) {
    return this.catalogService.findAll(q, category);
  }

  @Get('products/:id')
  getProduct(@Param('id') id: string) {
    return this.catalogService.findOne(id);
  }

  @Post('products')
  @UseGuards(JwtAuthGuard)
  @Roles('admin')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  createProduct(
    @Body() dto: CreateProductDto,
    @UploadedFile() image?: Express.Multer.File,
  ) {
    return this.catalogService.create(dto, image);
  }

  @Delete('products/:id')
  @UseGuards(JwtAuthGuard)
  @Roles('admin')
  deleteProduct(@Param('id') id: string) {
    return this.catalogService.remove(id);
  }

  @Post('internal/products/reserve-stock')
  reserveStock(@Body() body: { items: Array<{ productId: string; quantity: number }> }) {
    return this.catalogService.reserveStock(body.items || []);
  }
}
