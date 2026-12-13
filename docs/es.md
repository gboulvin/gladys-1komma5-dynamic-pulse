# 1KOMMA5° Dynamic Pulse

Tarifa eléctrica dinámica (Dynamic Pulse) y datos de gestión de energía Heartbeat de su cuenta 1KOMMA5°, en Gladys.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **1KOMMA5° Dynamic Pulse** y haga clic en **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

La integración usa la **nube** de 1KOMMA5° (la misma API que la aplicación móvil, no oficial y sin documentar: puede cambiar sin previo aviso).

La página de inicio de sesión del fabricante muestra ahora un captcha, así que no se puede usar una contraseña. Obtenga **una vez** un **token de actualización** con la herramienta comunitaria [onekommafive-login](https://github.com/mrebbert/1komma5-api): `pipx run --spec "onekommafive[login]" onekommafive-login`. Péguelo en **Token de actualización**; la integración renueva el acceso por sí misma y guarda el token renovado en su propio almacenamiento. Pegar un token nuevo lo reemplaza.

- **ID del sistema** (opcional): usar solo este sistema; vacío = todos los sistemas de la cuenta.
- **Franja más barata**: duración del periodo más barato buscado en las próximas 24 horas.
- **Intervalo de actualización**: frecuencia de lectura de la nube (mínimo 60 s, 300 s por defecto).

El botón **Probar la conexión** comprueba el token y cuenta sus sistemas.

## Dispositivos

Un dispositivo por sistema, con sensores de solo lectura: precio actual con todo incluido y precio spot (EUR/kWh), «precio por debajo de la media de 24 h», «en la franja más barata», producción solar, potencia de la red (negativa = inyección), consumo de la casa, nivel de batería y «Heartbeat en línea» (el latido de su gestor de energía).

La media es la de los precios conocidos de las próximas 24 horas. Los precios se publican en franjas de 15 minutos.

## Escenas y paneles

**Disparadores** (solo al cambiar, nunca al arrancar): _Comienza precio negativo_, _Precio por debajo de la media_, _Comienza la franja más barata_. Filtrables por sistema, dan el precio (y el fin de la franja).

**Acciones**: _Actualizar precios_; _Buscar la franja más barata_ (duración, en las próximas N horas: devuelve inicio, fin, precio medio y minutos hasta el inicio, para lanzar un aparato entonces); _Modo automático Heartbeat_ (activa o desactiva el modo automático de la IA).

**Widget** _Resumen de energía_: precio, solar, batería, indicador bajo la media, franja más barata, estado de Heartbeat y botones para actualizar y activar el modo automático. Las horas siguen la zona horaria del contenedor de la integración.

## Límites

El servicio solo funciona a través de la nube. Sin un token de actualización válido no se lee nada. Los precios Dynamic Pulse solo existen para sistemas compatibles.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/gboulvin/gladys-1komma5-dynamic-pulse/issues).
