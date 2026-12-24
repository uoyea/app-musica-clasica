# Crear las claves de acceso con Google

Solo hace falta una vez. Se hace en <https://console.cloud.google.com> con tu cuenta de Google.

1. Crea un proyecto nuevo, o elige uno que ya tengas para la app.
2. Abre **Google Auth Platform** y pulsa **Comenzar**. Pon el nombre de la app y un correo de asistencia, elige **Usuarios externos** y acepta.
3. En **Público**, deja la app en modo de prueba y añade como **usuarios de prueba** los correos que vayan a entrar. Los demás no podrán hasta que se publique.
4. En **Acceso a los datos**, añade solo `openid`, `email` y `profile`.
5. En **Clientes**, crea uno de tipo **Aplicación web**. En **URI de redireccionamiento autorizados** pon exactamente `http://localhost:3000/api/auth/google/callback`.
6. Copia el ID de cliente y el secreto en `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` del archivo `.env`. El secreto no se comparte ni se sube a GitHub.

Rellena también `SUPERADMIN_EMAIL` con el correo de Google del SuperAdmin.

Para la web publicada se crea otro cliente, con su propia dirección `https`.
