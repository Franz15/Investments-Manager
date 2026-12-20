# Instrucciones para agentes

Reglas para cualquier agente (Claude Code, Antigravity…) que toque los datos de Investments-Manager, por la API, el MCP `investments-manager` o la base de datos.

## Datos: usa las operaciones, no edites a lo bruto

Los datos son de dinero real y su historial importa. Antes de editar o borrar nada, busca la operación que hace lo que quieres y úsala.

- **Inversiones**
  - Compra: `POST /investments/:id/add` con `quantity`, `price` y `date`.
  - Venta: `POST /investments/:id/sell` con `date`. Si el efectivo no debe moverse, pasa `returnToSubAccount: false`.
  - Venta total: `POST /investments/:id/close`.
  - Split o contrasplit: `POST /investments/:id/split` con `from`, `to` y `date`. Por ejemplo, un contrasplit 25:1 es `from: 25, to: 1`.
  - No cambies `quantity` ni el precio con `PUT /investments/:id` para registrar una compra o una venta. Ese `PUT` es solo para corregir errores: deja un apunte "Corrección manual" en el historial.
- **Movimientos**
  - Ticket línea a línea: `PUT /transactions/:id/receipt`.
  - Dividir un movimiento en partes: `PUT /transactions/:id/splits`.
  - No cambies el importe de un movimiento que viene del banco.
- **Saldos**: tocar a mano el `balance` de una subcuenta es el último recurso. Hazlo solo si no hay una operación que lo mueva y el usuario te ha dado la cifra.
- **Borrar** (`DELETE`): nunca para "rehacer" algo. Si de verdad hace falta, pregunta antes y di qué se pierde.
- **Fechas**: usa la fecha real de la operación (la del correo del banco o del bróker), no la de hoy.
- **Lee antes de escribir**: haz el `GET` del recurso y mira qué tiene antes de cambiarlo. Si la edición cambia algo más de lo que pide el usuario, para y pregunta.
