# Cambios

## 0.5.0 (2027-01-02)

### Novedades

- Botón Nuevo mapa en Limpieza para que la Conga recorra la casa y guarde el plano (FEAT-47)
- Cuentas conjuntas entre varios usuarios (FEAT-50)
- Selector de estilos visuales y tres diseños de Resumen (FEAT-52)

### Arreglos

- Muestra pendiente en negativo y sobrante en positivo en Previsiones (FIX-51)

## 0.4.0 (2026-12-31)

### Novedades

- Rediseño de la interfaz: paleta neutra, IBM Plex Sans, Dashboard en tres paneles (patrimonio, rentabilidad y deuda) y color de acento del perfil en toda la app (FEAT-43)
- Portfolio Builder: comparar con las inversiones reales (por ISIN, por tipo o a mano), repartir una aportación sin vender y guardar varias carteras (FEAT-44)
- La app pasa a llamarse Lar, con módulos Dinero y Casa y permisos por usuario; 403 en las rutas de finanzas para quien solo tenga Casa (FEAT-45)
- Alta de usuarios desde el panel de administración (FEAT-45)
- Conga remota: puente WebSocket con el add-on conga6090-ha y vista `/conga` (FEAT-45)
- Limpieza: plano vectorial con zoom, zonas, horarios, recambios e historial; color según agua y segunda pasada (FEAT-46)
- Secciones renombradas: Dashboard a Resumen, Portfolio Builder a Carteras, Finanzas a Movimientos y Gestión de accesos a Accesos (FEAT-46)

### Mejoras

- Cada página se descarga al abrirla: la carga inicial baja de 381 a 228 KB (FEAT-43)
- Rentabilidad sin llamar a Yahoo Finance y valor de la cartera por agregación, sin cargar todo el historial (FEAT-43)

### Arreglos

- Portfolio Builder guarda los fondos de RV al añadirlos o quitarlos, admite pesos decimales y muestra los errores al guardar (FIX-42)
- Recupera el login anterior y el giro del loader con las animaciones del sistema desactivadas (FIX-43)

## 0.3.7.1 (2026-12-20)

### Arreglos

- Un apunte de historial con fecha pasada no pisa los títulos ni el precio actuales (FIX-41)

## 0.3.7 (2026-12-20)

### Novedades

- Las subcategorías suman en la previsión de su categoría madre (FEAT-41)
- Previsiones con sección de ahorro e inversión y colores nuevos (FEAT-41)
- Split y contrasplit, y editar una inversión sin perder el historial (FEAT-42)

## 0.3.6 (2026-12-16)

### Novedades

- Copiar el ticket línea a línea y categorizar cada producto (FEAT-40)

### Arreglos

- Previsiones permite avanzar a meses futuros (FIX-40)

## 0.3.5 (2026-12-16)

### Arreglos

- Versión de la app desde package.json en login y barra lateral (FIX-39)

## 0.3.4 (2026-12-16)

### Arreglos

- Previsiones solo en los meses en que están vigentes (FIX-38)

## 0.3.3 (2026-12-16)

### Novedades

- Dividir un movimiento en varias categorías (FEAT-39)

## 0.3.2 (2026-11-17)

### Arreglos

- Balance-daily y evolution con coste lineal (FIX-36)

## 0.3.1 (2026-07-23)

### Novedades

- MCP de Claude con acceso admin multiperfil (FEAT-37)

### Arreglos

- Escalera de rangos para el historial completo de bancos (FIX-35)
