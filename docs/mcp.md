# Servidor MCP

Un agente compatible con MCP puede consultar y administrar el negocio en
`/api/mcp`. El endpoint usa HTTP sin sesiones y admite la revisión 2026-07-28 del
protocolo y las anteriores que cubre el SDK oficial.

## Conexión

1. En **Mi cuenta → Tokens para agentes**, el owner crea un token con los permisos
   y la caducidad que necesite. El token se muestra una sola vez.
2. El cliente lo envía en cada petición: `Authorization: Bearer <token>`.

## Permisos

El agente solo ve las herramientas que su token permite.

| Permiso    | Herramientas                                                                 |
| ---------- | ---------------------------------------------------------------------------- |
| `read`     | `list_expenses`, `list_sales`, `get_summary`, `get_catalog`, `list_contacts` |
| `expenses` | `create_expense`                                                             |
| `sales`    | `create_sale`                                                                |
| `delete`   | `delete_expense`, `restore_expense`, `delete_sale`, `restore_sale`           |
| `admins`   | `create_admin_user`                                                          |

Los tokens anteriores a los permisos conservan `expenses` y `admins`, sin caducidad.
Para darles otros permisos hay que crear un token nuevo y revocar el anterior.

## Datos

- Los importes son pesos mexicanos con hasta dos decimales, sin separador de miles.
- Las fechas son `YYYY-MM-DD` en la hora de la Ciudad de México.
- Las ventas usan los precios, costos y comisiones del catálogo, como en la app.
  `unitPrice` y `commissionPercent` los cambian solo para esa venta.
- Eliminar solo marca el registro, así que se puede restaurar. Con `deleted: true`,
  los listados muestran lo eliminado.

## Código

Las herramientas están en `src/lib/mcp/server.ts` y sus validaciones en
`src/lib/mcp/schemas.ts`. Pruebas: `node --test scripts/mcp.test.ts`.
