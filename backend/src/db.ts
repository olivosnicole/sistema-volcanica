// Única conexión a la base de datos. Cada PrismaClient abre su propio grupo de conexiones,
// y los planes gratuitos en la nube permiten pocas: todos los módulos deben usar esta.
import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();
