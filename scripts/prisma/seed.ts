// prisma/seed.ts
import { PrismaClient } from '@prisma/client';
import { parseHorarios } from '../import-horarios'; // Ajusta la ruta si es necesario

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Iniciando sembrado de base de datos...');

  // 1. Crear Roles Básicos
  const rolesData = ['PROFESOR', 'TUTOR', 'JEFE_DEPARTAMENTO', 'DIRECCION', 'ADMINISTRADOR'];
  
  for (const roleName of rolesData) {
    await prisma.role.upsert({
      where: { name: roleName },
      update: {},
      create: { name: roleName },
    });
  }
  console.log('✅ Roles creados.');

  // Obtener IDs de roles para asignar
  const roleProfesor = await prisma.role.findUnique({ where: { name: 'PROFESOR' } });
  const roleAdmin = await prisma.role.findUnique({ where: { name: 'ADMINISTRADOR' } });

  // 2. Obtener datos del Excel (Tu script mágico)
  const teachers = parseHorarios();

  console.log(`💾 Guardando ${teachers.length} profesores en MariaDB...`);

  for (const t of teachers) {
    // Buscar si existe o crear
    const user = await prisma.user.upsert({
      where: { email: t.email },
      update: {
        fullName: t.fullName,
        department: t.department,
        normalizedName: t.normalizedName
      },
      create: {
        email: t.email,
        fullName: t.fullName,
        department: t.department,
        normalizedName: t.normalizedName,
        roles: {
          create: {
            roleId: roleProfesor!.id // Todos son profesores por defecto
          }
        }
      },
    });

    // Asignar Admin a los elegidos (tu prompt original)
    const admins = ['rmartinezram@iesfelixdeazara.com', 'responsablemia@iesfelixdeazara.com'];
    if (admins.includes(t.email)) {
       // Verificar si ya tiene rol admin para no duplicar error
       const hasAdmin = await prisma.userRole.findUnique({
           where: { userId_roleId: { userId: user.id, roleId: roleAdmin!.id }}
       });
       
       if (!hasAdmin) {
           await prisma.userRole.create({
               data: { userId: user.id, roleId: roleAdmin!.id }
           });
           console.log(`👮‍♂️ Admin asignado a: ${t.email}`);
       }
    }

    // 3. Guardar Horario (Borramos el anterior para evitar duplicados al re-ejecutar seed)
    await prisma.scheduleSlot.deleteMany({ where: { userId: user.id } });

    if (t.schedule.length > 0) {
      const scheduleData = t.schedule.map(slot => ({
        userId: user.id,
        day: slot.day,
        timeSlot: slot.timeSlot,
        type: slot.type,
        location: slot.location,
        subjects: slot.subjects ? slot.subjects.join(', ') : null,
        groups: slot.groups ? slot.groups.join(', ') : null,
      }));

      await prisma.scheduleSlot.createMany({
        data: scheduleData
      });
    }
  }

  console.log('🏁 ¡Sembrado completado con éxito!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });