import { PrismaClient } from '@prisma/client';
import { randomBytes, scryptSync } from 'node:crypto';

const prisma = new PrismaClient();

function hashSeedPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export const INITIAL_PRODUCTS = [
  {
    sku: 'OLJCESPC7Z',
    name: 'Sunglasses',
    description: 'Add a modern touch to your outfits with these sleek aviator sunglasses.',
    pictureKey: 'products/sunglasses.jpg',
    priceUsdCents: 1999,
    categories: ['accessories'],
    stockCount: 85,
  },
  {
    sku: '66VCHSJNUP',
    name: 'Tank Top',
    description: 'Perfectly cropped cotton tank, with a scooped neckline.',
    pictureKey: 'products/tank-top.jpg',
    priceUsdCents: 1899,
    categories: ['clothing', 'tops'],
    stockCount: 120,
  },
  {
    sku: '1YMWWN1N4O',
    name: 'Watch',
    description: 'This gold-tone stainless steel watch will work with most of your outfits.',
    pictureKey: 'products/watch.jpg',
    priceUsdCents: 10999,
    categories: ['accessories'],
    stockCount: 42,
  },
  {
    sku: 'L9ECAV7KIM',
    name: 'Loafers',
    description: 'A neat addition to your summer wardrobe.',
    pictureKey: 'products/loafers.jpg',
    priceUsdCents: 8999,
    categories: ['footwear'],
    stockCount: 64,
  },
  {
    sku: '2ZYFJ3GM2N',
    name: 'Hairdryer',
    description:
      "This lightweight hairdryer has 3 heat and speed settings. It's perfect for travel.",
    pictureKey: 'products/hairdryer.jpg',
    priceUsdCents: 2499,
    categories: ['hair', 'beauty'],
    stockCount: 55,
  },
  {
    sku: '0PUK6V6EV0',
    name: 'Candle Holder',
    description: 'This small but intricate candle holder is an excellent gift.',
    pictureKey: 'products/candle-holder.jpg',
    priceUsdCents: 1899,
    categories: ['decor', 'home'],
    stockCount: 95,
  },
  {
    sku: 'LS4PSXUNUM',
    name: 'Salt & Pepper Shakers',
    description: 'Add some flavor to your kitchen.',
    pictureKey: 'products/salt-and-pepper-shakers.jpg',
    priceUsdCents: 1849,
    categories: ['kitchen'],
    stockCount: 110,
  },
  {
    sku: '9SIQT8TOJO',
    name: 'Bamboo Glass Jar',
    description: 'This bamboo glass jar can hold 57 oz (1.7 l) and is perfect for any kitchen.',
    pictureKey: 'products/bamboo-glass-jar.jpg',
    priceUsdCents: 549,
    categories: ['kitchen'],
    stockCount: 150,
  },
  {
    sku: '6E92ZMYYFZ',
    name: 'Mug',
    description: 'A simple mug with a mustard interior.',
    pictureKey: 'products/mug.jpg',
    priceUsdCents: 899,
    categories: ['kitchen'],
    stockCount: 200,
  },
];

async function main() {
  for (const item of INITIAL_PRODUCTS) {
    await prisma.product.upsert({
      where: { sku: item.sku },
      update: {},
      create: item,
    });
  }

  const demoUsers = [
    {
      username: 'admin',
      email: 'admin@online-boutique.local',
      password: process.env.SEED_ADMIN_PASSWORD || 'admin123',
      role: 'admin',
    },
    {
      username: 'shopper',
      email: 'shopper@online-boutique.local',
      password: process.env.SEED_SHOPPER_PASSWORD || 'shopper123',
      role: 'customer',
    },
  ];

  for (const u of demoUsers) {
    await prisma.user.upsert({
      where: { username: u.username },
      update: {},
      create: {
        username: u.username,
        email: u.email,
        passwordHash: hashSeedPassword(u.password),
        role: u.role,
      },
    });
  }

  const auditCount = await prisma.auditLog.count();
  if (auditCount === 0) {
    await prisma.auditLog.create({
      data: {
        action: 'CATALOG_SEEDED',
        resourceType: 'Product',
        actorIdentity: 'seed-script',
        cloudProvider: process.env.CLOUD_PROVIDER || 'aws',
        dbAuthMode: process.env.DB_AUTH_MODE || 'password',
        metadata: { productCount: INITIAL_PRODUCTS.length, usersSeeded: demoUsers.length },
      },
    });
  }

  console.log(`Seeded ${INITIAL_PRODUCTS.length} products and ${demoUsers.length} users (admin, shopper).`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
