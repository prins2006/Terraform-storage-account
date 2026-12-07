import { IsInt, IsString, IsUUID, Max, Min } from 'class-validator';

export class AddToCartDto {
  @IsUUID()
  productId!: string;

  @IsInt()
  @Min(1)
  @Max(50)
  quantity!: number;
}

export class UpdateCartItemDto {
  @IsInt()
  @Min(0)
  @Max(50)
  quantity!: number;
}

export function extractSessionId(headerValue?: string): string {
  const cleaned = (headerValue || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) {
    return 'guest-default-session';
  }
  return cleaned.slice(0, 64);
}
