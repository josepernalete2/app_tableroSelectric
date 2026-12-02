import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import bcrypt from 'bcryptjs'; // Encriptar contraseñas con bcryptjs

const connectionString = process.env.DATABASE_URL || 'postgresql://postgres:admin123@localhost:5432/inspecciones?schema=public';
const isLocalhost = connectionString.includes('localhost') || connectionString.includes('127.0.0.1');

const pool = new pg.Pool({ 
  connectionString,
  ssl: isLocalhost ? false : { rejectUnauthorized: false }
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('--- Iniciando Seeding de Usuarios Base ---');
  console.log('Verificando usuarios iniciales (sin crear empresas de prueba)...');

  // Generamos los hashes de las contraseñas antes de crearlas (solo si no existen)
  const hashedPassword1 = await bcrypt.hash('tobby 1', 10);
  const hashedPassword2 = await bcrypt.hash('admin2', 10);

  await prisma.user.upsert({
    where: { username: 'admin1' },
    update: {},
    create: {
      id: 'u-1',
      username: 'admin1',
      password: hashedPassword1,
      role: 'ADMIN'
    }
  });

  await prisma.user.upsert({
    where: { username: 'admin2' },
    update: {},
    create: {
      id: 'u-2',
      username: 'admin2',
      password: hashedPassword2,
      role: 'ADMIN'
    }
  });
  console.log('Usuarios base verificados con éxito (sin modificar usuarios existentes).');

  // Seeding Idempotente del Catálogo Maestro de Artefactos (Censo de Carga)
  const catalogPath = path.resolve(process.cwd(), 'prisma', 'data', 'catalogo_censo_carga.json');
  if (fs.existsSync(catalogPath)) {
    const rawCatalog = JSON.parse(fs.readFileSync(catalogPath, 'utf-8'));
    const artefactos = Array.isArray(rawCatalog?.artefactos) ? rawCatalog.artefactos : [];
    const payload = artefactos
      .filter((item) => item?.slug && item?.nombre)
      .map((item) => ({
        slug: String(item.slug),
        nombre: String(item.nombre),
        categoria: String(item.categoria || 'General'),
        perfil: String(item.perfil || 'AMBOS').toUpperCase(),
        watts: Number(item.watts) || 0,
        horasDia: Number(item.horasDia) > 0 ? Number(item.horasDia) : 1,
        horasEstimadas: Boolean(item.horasEstimadas),
        esSistema: item.esSistema !== undefined ? Boolean(item.esSistema) : true,
        activo: true
      }));
    console.log(`Sincronizando ${payload.length} artefactos en catalogo_artefactos...`);
    if (payload.length > 0) {
      await prisma.catalogoArtefacto.createMany({
        data: payload,
        skipDuplicates: true
      });
    }
    const totalCatalogo = await prisma.catalogoArtefacto.count();
    console.log(`Catálogo de artefactos verificado: ${totalCatalogo} registros en catalogo_artefactos.`);
  }

  console.log('--- Seeding completado con éxito ---');
}

main()
  .catch((e) => {
    console.error('Error durante el seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });