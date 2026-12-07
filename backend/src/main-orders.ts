import { OrdersAppModule } from './apps/orders-app.module';
import { startService } from './bootstrap.helper';

process.env.SERVICE_NAME = process.env.SERVICE_NAME || 'orders-service';
void startService(OrdersAppModule, 3002);
