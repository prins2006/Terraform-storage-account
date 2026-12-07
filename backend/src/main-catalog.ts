import { CatalogAppModule } from './apps/catalog-app.module';
import { startService } from './bootstrap.helper';

process.env.SERVICE_NAME = process.env.SERVICE_NAME || 'catalog-service';
void startService(CatalogAppModule, 3001);
