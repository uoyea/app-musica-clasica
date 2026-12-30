# Instalar Ollama en Windows

Ollama ejecuta modelos de IA en tu propio PC. El generador local de fichas ([F-22](../specs/F-22.md)) lo usa para redactar, repasar y traducir sin gastar la cuota de la IA externa. Esta guía cubre la instalación, los modelos y cómo poner en marcha el generador.

Todo lo que dice esta guía está sacado de la [documentación oficial de Ollama](https://docs.ollama.com/windows). Si algo no coincide con lo que ves, manda la documentación oficial: avisa para corregir la guía.

## Requisitos

- Windows 10 22H2 o posterior.
- Una tarjeta NVIDIA con 12 GB de memoria (F-22 elige los modelos para ese tamaño) y el driver 551.61 o posterior. Para ver tu versión, abre una terminal y escribe `nvidia-smi`: aparece arriba, en «Driver Version». Las RTX de la serie 50 están [soportadas](https://docs.ollama.com/gpu).
- Espacio en disco: unos 4 GB para el programa y varios GB más por cada modelo. El tamaño de cada uno aparece en su página de la biblioteca de Ollama.

## 1. Instalar

1. Descarga `OllamaSetup.exe` desde [ollama.com/download](https://ollama.com/download).
2. Ábrelo y sigue los pasos. No pide permisos de administrador: se instala en tu carpeta de usuario.
3. Al terminar, Ollama queda en marcha en segundo plano, con un icono junto al reloj de Windows.

Si quieres instalarlo en otra carpeta, ábrelo desde una terminal así: `OllamaSetup.exe /DIR="D:\Ollama"`.

## 2. Elegir dónde se guardan los modelos (opcional)

Por defecto, los modelos se guardan en `C:\Users\<tu usuario>\.ollama\models`. Si en `C:` no tienes espacio, cámbialo **antes** de descargarlos:

1. En Configuración de Windows, busca «variables de entorno» y abre «Editar las variables de entorno de esta cuenta».
2. Añade una variable `OLLAMA_MODELS` con la carpeta que quieras, por ejemplo `D:\ollama-models`.
3. Cierra Ollama desde su icono junto al reloj («Quit») y vuelve a abrirlo desde el menú Inicio.

## 3. Comprobar que funciona

Abre una terminal **nueva** (PowerShell) y escribe:

```powershell
ollama --version
curl.exe http://localhost:11434
```

La primera muestra la versión. La segunda debe responder que Ollama está en marcha (`Ollama is running`).

Si `ollama` no se reconoce como comando, la terminal se abrió antes de instalarlo. Si es la terminal de VS Code, cierra VS Code entero y vuelve a abrirlo.

## 4. Descargar los modelos

F-22 propone dos candidatos para empezar: [`gemma4:12b`](https://ollama.com/library/gemma4:12b) y [`ministral-3:14b`](https://ollama.com/library/ministral-3:14b). Los modelos definitivos se deciden más adelante, comparando fichas de prueba de los dos.

```powershell
ollama pull gemma4:12b
ollama pull ministral-3:14b
ollama list
```

Cada descarga tarda según tu conexión. Al final, `ollama list` debe mostrar los dos.

## 5. Probar que usan la tarjeta gráfica

Haz una pregunta a cada modelo y, mientras sigue cargado, mira dónde se está ejecutando:

```powershell
ollama run gemma4:12b "Resume en dos frases quién fue Johann Sebastian Bach."
ollama ps
```

En la columna `PROCESSOR`:

- `100% GPU`: el modelo cabe entero en la tarjeta. Es lo que queremos.
- Algo como `48%/52% CPU/GPU`: no cabe entero y una parte va en la memoria del PC. Funciona, pero mucho más lento.
- `100% CPU`: no está usando la tarjeta. Revisa el driver.

Repite con `ministral-3:14b`. Un modelo se descarga de la memoria solo, a los pocos minutos sin usarlo.

Dos cosas que pueden despistar con `gemma4:12b`:

- Razona antes de responder (tiene la capacidad «thinking»), así que tarda un poco más en empezar.
- `ollama ps` le atribuye un tamaño mucho menor que el real, aunque se ejecuta en la tarjeta. Si dudas, mira la memoria ocupada con `nvidia-smi`.

Comprobado el 2026-12-26 con una RTX 5070 de 12 GB y Ollama 0.40.26: los dos modelos se ejecutan en la tarjeta, `gemma4:12b` a unos 120 tokens por segundo y `ministral-3:14b` a unos 67.

## 6. Poner en marcha el generador

1. Con la API en marcha, entra en el panel como SuperAdmin, abre «Lotes» y crea el token del generador. Se ve una sola vez: cópialo.
2. En el archivo `.env` de la raíz del proyecto, rellena:
   - `GENERATOR_TOKEN`: el token que acabas de copiar.
   - `GENERATOR_WRITER_MODEL`: el modelo que redacta, por ejemplo `gemma4:12b`.
   - `GENERATOR_REVIEWER_MODEL`: el que repasa. Tiene que ser otro, por ejemplo `ministral-3:14b`.
   - `GENERATOR_TRANSLATOR_MODEL`: el que traduce al catalán. Si lo dejas vacío, traduce el que redacta.
   - `API_URL`: ya viene para la API en tu PC. Para la del servidor, su dirección con `https`.
3. Abre una terminal en la carpeta del proyecto y escribe `pnpm generator:start`.

Al arrancar, comprueba que Ollama responde y que tiene los modelos. Si falta alguno, dice cómo descargarlo. Después reserva hasta 10 obras de la cola, genera sus fichas y las entrega, y vuelve a empezar. Cada ficha tarda alrededor de un minuto. Cuando no hay nada pendiente, mira la cola cada minuto.

Para pararlo, pulsa Ctrl+C: libera las obras que tenía reservadas, que vuelven a la cola. Si cierras la terminal sin más, vuelven solas a los 10 minutos.

El generador pide a Ollama una ventana de contexto de 16.384 tokens y le pide que no razone antes de responder ([ADR 0014](adr/0014-programa-del-generador.md)). Con esa ventana, `ministral-3:14b` no cabe entero en una tarjeta de 12 GB (`ollama ps` muestra algo como `15%/85% CPU/GPU`): funciona, pero algo más lento.

## 7. Elegir los modelos

Antes del primer lote grande, compara fichas de prueba de los modelos candidatos. Con la API en marcha y el token en `.env`:

```powershell
pnpm generator:evaluate gemma4:12b ministral-3:14b
```

Sin nombres, usa el modelo de redactar y el de repasar de `.env`. Hacen falta al menos dos: cada uno redacta y traduce, y cada uno de los otros repasa. Con dos son 2 combinaciones de 10 obras, unos 20 o 30 minutos.

No reserva ni entrega nada: la cola no cambia. Deja las fichas en la carpeta `evaluations` del proyecto, que no se sube al repositorio, en una subcarpeta con la fecha y la hora:

- `resumen.md`: por combinación, las fichas hechas y fallidas, el tiempo medio por ficha, las afirmaciones que quitó el repaso, las respuestas no válidas, las secciones redactadas otra vez y cuántas salieron con catalán.
- Una carpeta por combinación, con una ficha por obra en castellano y catalán. Cada afirmación lleva el número de sus fuentes, que están al final.

Las obras son las 10 de `apps/local-generator/evaluation-works.json`. Si una no está en tu catálogo o sus fuentes no responden, el resumen la marca y sigue con las demás. Estas fichas no pasan las comprobaciones del servidor, como la de las cifras.

## Seguridad

- El token del generador va solo en `.env`, que no se sube al repositorio. Si se filtra, revócalo en «Lotes» y crea otro.
- Ollama solo escucha en tu propio PC (`127.0.0.1`, puerto `11434`). Así lo pide la app: el generador solo se conecta a Ollama en `localhost`. **No cambies** la variable `OLLAMA_HOST`, o cualquiera de tu red podría usar tus modelos.
- El generador encontrará Ollama en `http://localhost:11434`, que es el valor de `OLLAMA_URL` en `.env.example`.

## Si algo falla

- **Arranque con Windows:** Ollama se abre al iniciar sesión. Si no lo quieres, desactívalo en el Administrador de tareas, pestaña «Aplicaciones de arranque».
- **Registros:** pulsa Win+R y escribe `explorer %LOCALAPPDATA%\Ollama`. Los del servidor están en `server.log`.
- **Desinstalar:** en Configuración → Aplicaciones → Aplicaciones instaladas, busca Ollama y desinstálalo. Si cambiaste `OLLAMA_MODELS`, los modelos no se borran: elimina esa carpeta a mano.
