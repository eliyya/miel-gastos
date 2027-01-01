# Martín del Campo

App interna para administrar el negocio de miel Martín del Campo: gastos, ventas y estadísticas.
Todos los usuarios creados manualmente trabajan sobre la misma libreta del negocio.

## Stack

- Next.js 16 App Router
- React 19
- TypeScript 6
- Tailwind CSS 4
- shadcn/ui sobre Base UI
- PostgreSQL
- Prisma 7 y Prisma 8 RC en paralelo
- Sesiones con correo, contrasena y TOTP

## Desarrollo

Requiere Node.js 26 (`.nvmrc`).

```bash
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

La app usa `DATABASE_URL` de `.env`:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/postgres?uselibpqcompat=true&sslmode=require"
APP_OWNER_EMAIL="elimacmun@gmail.com"
APP_OWNER_NAME="Eli"
APP_OWNER_PASSWORD="change-me-12345"
```

En esta maquina, `.env` apunta a la base de Supabase del proyecto.

## Prisma en paralelo

`pnpm db:generate` genera los clientes de Prisma 7 y Prisma 8 desde el mismo
esquema. Prisma 7 mantiene las consultas actuales y las migraciones; el cliente de
Prisma 8 se importa desde `@/lib/prisma8`. Consulta
[`docs/prisma-paralelo.md`](docs/prisma-paralelo.md) para ver los comandos y las
diferencias entre las dos versiones.

La migración es progresiva: lo nuevo usa Prisma 8 y, cuando un cambio necesita modificar
un archivo que usa Prisma 7, ese archivo se pasa a Prisma 8 en el mismo cambio.

## Navegación

La página principal (`/`) muestra las estadísticas del negocio y permite registrar
gastos y ventas mediante los botones del encabezado, sin salir del resumen.
Los filtros de fechas y agrupación se conservan al guardar un movimiento.
La sección de gastos tiene su propia ruta, `/expenses`, con el diálogo de registro y los
últimos 40 movimientos. La tabla incluye proveedor, método de pago, moneda,
responsable y fecha de registro. `/statistics` redirige al inicio conservando los filtros
de los enlaces anteriores.

Un gasto se elimina desde el menú «⋯» de su fila. El aviso permite deshacerlo durante
10 segundos. El registro se oculta con `deletedAt`, pero permanece en la base de datos y
en los respaldos.

## Flujo de usuario

1. Crea usuarios manualmente desde consola.
2. El usuario entra con correo y contrasena temporal.
3. Escanea el QR TOTP.
4. Confirma el codigo de 6 digitos.
5. Registra gastos desde el tablero principal.

Los gastos son compartidos entre todos los usuarios del negocio. La cuenta que captura el movimiento queda guardada como referencia interna.

## Gastos recurrentes

En el modal de gasto, «Guardar como recurrente» guarda monto, categoría, método de pago,
proveedor y descripción (`RecurringExpense`), sin la fecha y sin registrar el gasto.
«Usar un gasto recurrente» llena el formulario con esos datos, que se pueden cambiar antes
de guardar. Guardar otra vez la misma descripción y proveedor actualiza el existente.

No se registran gastos automáticamente. Pruebas: `node --test scripts/recurring-expenses.test.ts`.

## Ventas

`/sales` consulta las ventas del negocio, con paginación de 40 registros. Cada fila
se despliega con clic o con el botón accesible por teclado para mostrar productos,
cantidades, precios, subtotales, costos y comisiones. El botón «Registrar venta» abre
un modal para capturar varios productos, fecha, cliente opcional, vendedor y tarjeta.
La tasa de tarjeta inicia en 4.06% y puede cambiarse. El modal calcula una vista previa;
el servidor valida los datos y guarda todos los valores históricos en una transacción.
Si el catálogo cambia durante la captura, solicita revisar los nuevos importes.
El precio unitario se puede ajustar por partida para dar un precio especial (incluido
cero para cortesías), y también la comisión del vendedor (de 0 a 100%), sin modificar
el catálogo. Si el vendedor no tiene comisión configurada para un producto, se escribe
en la venta. Los costos se obtienen del servidor; las comisiones se calculan sobre el importe efectivamente vendido.
Cada venta puede eliminarse desde el menú «⋯» de su fila, con un aviso para deshacerlo
durante 10 segundos. Como los gastos, se oculta con `deletedAt` y conserva sus partidas;
los totales se actualizan al terminar.

`/sales/catalog` permite administrar productos, vendedores y porcentajes por
producto. Desactivar un registro conserva el historial. Una comisión vacía significa
sin configurar; 0% significa que el vendedor no cobra comisión.

Cada ficha muestra el ID del vendedor y permite asociarlo opcionalmente a un
usuario. Un usuario puede asociarse a un solo vendedor. Al abrir «Registrar
venta», se selecciona el vendedor activo asociado al usuario conectado; todos
los administradores pueden cambiarlo. Sin asociación o con un vendedor
inactivo, se solicita seleccionar uno. La asociación puede quitarse desde el
catálogo y no modifica ventas anteriores.

El esquema separa `Sale` y `SaleItem`. Cada partida conserva el nombre, precio y
costo unitarios del producto y el porcentaje del vendedor. La venta conserva el
nombre del vendedor, fecha sin hora, cliente opcional y tasa de tarjeta (cero sin
tarjeta). Los importes se almacenan en centavos y los porcentajes en puntos base:
4.06% = 406. Los subtotales, producción, pago al vendedor, costo total y ganancia
se calculan usando exclusivamente esos valores históricos, sin metadata duplicada.
La comisión se redondea al centavo por partida y la tarjeta sobre el subtotal total.
La ganancia es el margen de la venta; no descuenta de nuevo los gastos de la libreta.

Aplicar el esquema antes de usar estas pantallas: `pnpm exec prisma7 migrate deploy`.
Pruebas de cálculos: `node --test scripts/sales.test.mjs` (Node 26).

## Comisiones

`/commissions` muestra lo vendido y la comisión generada por cada vendedor, lo que ya
se le pagó y lo pendiente. El período filtra lo vendido, la comisión y lo pagado; lo
pendiente siempre es la deuda total: comisiones de las ventas vigentes menos los pagos
registrados (`CommissionPayment`).

Se admiten pagos parciales, pero no mayores a lo pendiente. Un pago se elimina desde su
menú «⋯» y se puede deshacer. Si se elimina una venta ya pagada, el vendedor queda con
saldo a favor, que se descuenta de sus siguientes comisiones.

Los pagos no se agregan a la libreta de gastos ni cambian las estadísticas: el margen de
ventas ya descuenta las comisiones. Pruebas: `node --test scripts/commissions.test.ts`.

## Webhook de EasyStore

El endpoint `POST /api/webhooks/easystore` recibe ventas `sale.completed` de
EasyStore, valida su firma HMAC y registra los productos con sus costos y
comisiones configurados en este catálogo. Consulta
[`docs/easystore-webhooks.md`](docs/easystore-webhooks.md) para configurar el
secreto y el mapeo de IDs externos. Un OWNER genera el secreto de una sola vista
y activa o desactiva el webhook desde Mi cuenta (`/settings`). Requiere aplicar
las migraciones y configurar `EASYSTORE_WEBHOOK_ENCRYPTION_KEY` en el servidor;
la integración empieza desactivada. El campo `seller.external_id` debe coincidir
con el ID de un vendedor existente de Martín del Campo. La venta se atribuye al
usuario vinculado a ese vendedor o, si no tiene uno, al owner más antiguo.

## Agentes (MCP)

Un agente puede consultar y administrar el negocio en `/api/mcp` con un token
creado en Mi cuenta (`/settings`), limitado por permisos y caducidad. Consulta
[`docs/mcp.md`](docs/mcp.md).

## Usuarios

El registro publico esta cerrado. Para crear un usuario:

```bash
pnpm user:create
```

El comando solicita correo, nombre opcional, rol (ADMIN por defecto u OWNER) y contraseña con confirmación. La contraseña no se muestra mientras se escribe ni se pasa como argumento al comando. Usa Ctrl+C para cancelar. Requiere una terminal interactiva y crea la cuenta en la base configurada en `DATABASE_URL`.

El login solicita primero correo y contraseña. Si el usuario tiene TOTP activo, solicita el código en un segundo paso. En el primer acceso, la app envía al usuario a configurar su QR.

## Datos iniciales

`pnpm db:seed` crea el usuario owner si no existe y registra el gasto inicial de envases:

- $60.00 MXN por 20 botellas para miel a $3.00 cada una.

## Respaldo JSON

En **Mi cuenta → Respaldo de la base de datos**, un OWNER con TOTP activo puede
descargar todos los registros de las diez tablas de la aplicación. La descarga
incluye usuarios, sesiones, tokens, gastos, productos, vendedores, comisiones,
ventas, partidas y configuración de EasyStore, sin filtros por usuario o fecha.

`GET /api/backup` valida la sesión y el rol en el servidor y responde como archivo
adjunto sin caché. Prisma 8 ejecuta una sola consulta de lectura para obtener una
instantánea consistente. El JSON contiene `format`, `version`, `exportedAt`,
`counts`, `schema` (contrato de datos) y `data` (registros por tabla). Conserva los
IDs y las claves foráneas; las tablas vacías se representan como arreglos vacíos.

El archivo contiene información sensible, incluidos hashes de contraseñas y
secretos TOTP. Conserva el respaldo de forma privada. No incluye variables de
entorno, archivos ni tablas internas de migraciones de Prisma. Guarda por separado
`EASYSTORE_WEBHOOK_ENCRYPTION_KEY`: es necesaria para recuperar el secreto cifrado
del webhook. La importación/restauración del JSON todavía no tiene interfaz;
requiere reconstruir el esquema con las migraciones e importar respetando las
relaciones.

## Comandos utiles

```bash
pnpm lint
pnpm build
pnpm db:studio
pnpm user:create
```
