import { Controller, Get, Inject, NotFoundException, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { OBJECT_STORAGE_PROVIDER } from '../cloud/cloud.constants';
import type { ObjectStorageProvider } from '../cloud/interfaces/object-storage.interface';

@Controller('api/v1/media')
export class MediaController {
  constructor(
    @Inject(OBJECT_STORAGE_PROVIDER)
    private readonly storageProvider: ObjectStorageProvider,
  ) {}

  @Get('products/:fileName')
  async getProductImage(@Param('fileName') fileName: string, @Res() res: Response) {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '');
    if (!safeName) {
      throw new NotFoundException('Invalid media key');
    }

    try {
      const obj = await this.storageProvider.getObject(`products/${safeName}`);
      res.setHeader('Content-Type', obj.contentType || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(obj.body);
    } catch {
      throw new NotFoundException(`Product image ${safeName} not found in object storage`);
    }
  }
}
