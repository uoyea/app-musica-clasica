# Crear las claves de acceso con Google

Solo hace falta una vez. Se hace en <https://console.cloud.google.com> con tu cuenta de Google.

1. Crea un proyecto nuevo, o elige uno que ya tengas para la app.
2. Abre [Google Auth Platform](https://console.cloud.google.com/auth/overview) y pulsa **Get started** (Comenzar). Pon el nombre de la app y tu correo de asistencia, elige **External** (Externo) y añade un correo de contacto. No elijas **Personal**: solo podrías entrar tú y no se puede cambiar después.
3. Abre [Clients](https://console.cloud.google.com/auth/clients) (Clientes), pulsa **Create client** y elige **Web application** (Aplicación web). En **Authorized redirect URIs** (URI de redireccionamiento autorizados) pon exactamente `http://localhost:3000/api/auth/google/callback`.
4. Al crearlo, copia el ID de cliente y el secreto en `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` del archivo `.env`. Google solo enseña el secreto completo en ese momento: si se pierde, hay que crear otro. No se comparte ni se sube a GitHub.

La app solo pide `openid`, `email` y `profile`. Con esos permisos, según [Google](https://support.google.com/cloud/answer/15549945), no hace falta apuntar usuarios de prueba.

Rellena también `SUPERADMIN_EMAIL` con el correo de Google del SuperAdmin.

Para la web publicada se crea otro cliente, con su propia dirección `https`.
