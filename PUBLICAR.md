# Guía: publicar Solot Chat (GitHub + Render)

Esta guía te lleva de cero a tener la app pública. Tiempo estimado: 20–30 min.

---

## Parte 1 — Subir a GitHub

El repo remoto ya existe (`github.com/adyonchain/solot-chat`) y los commits
ya están hechos localmente. Solo falta empujarlos. Abre una terminal en la
carpeta del proyecto y corre:

```bash
git push origin main
```

Si te pide credenciales, GitHub ya no acepta contraseñas: usa un **Personal
Access Token** (github.com → Settings → Developer settings → Personal access
tokens → Generate new token, con permiso `repo`) y pégalo como contraseña.
O más fácil: instala [GitHub Desktop](https://desktop.github.com) y haz push
desde ahí.

**Verifica:** entra a https://github.com/adyonchain/solot-chat y confirma que
ves `render.yaml`, `.npmrc` y los archivos corregidos.

> Nota de seguridad: `client/.env` (con tu API key de Helius) está en
> `.gitignore` y NO se sube. Así debe quedarse. En producción esos valores
> van como variables de entorno en Render.

---

## Parte 2 — Deploy en Render

1. **Crea la cuenta:** https://render.com → "Sign up" → entra con tu GitHub.

2. **Nuevo Blueprint:** en el dashboard, botón **New +** → **Blueprint** →
   conecta el repo `adyonchain/solot-chat`. Render lee el `render.yaml` del
   repo y propone el servicio `solot-chat` automáticamente.

3. **Variables de entorno:** Render te pedirá los valores marcados como
   `sync: false`:

   | Variable | Valor |
   | --- | --- |
   | `ANTHROPIC_API_KEY` | tu API key de Anthropic (empieza con `sk-ant-`) |
   | `SOLANA_RPC_URL` | tu URL de Helius devnet (la misma de `client/.env`) |
   | `VITE_SOLANA_RPC_URL` | la misma URL de Helius |
   | `VITE_PRIVY_APP_ID` | tu App ID de Privy (25 caracteres, el de `client/.env`) |

4. **Apply / Deploy.** El primer build tarda ~5–10 min (compila
   `better-sqlite3` y el frontend). Cuando termine, tu URL será algo como
   `https://solot-chat.onrender.com`.

5. **Configura Privy para el nuevo dominio:** en https://dashboard.privy.io →
   tu app → **Settings → Allowed domains** (o "Clients") → agrega
   `https://solot-chat.onrender.com`. Sin este paso el login por email
   fallará en producción (Privy rechaza dominios no autorizados).

6. **Prueba el demo completo** en la URL pública:
   - Login con tu email (código de Privy)
   - "Pedir airdrop" en el panel lateral (si el faucet limita, usa
     faucet.solana.com)
   - "¿cuál es mi saldo?" → tarjeta de saldo
   - "envía 0.01 SOL a <dirección>" → tarjeta de seguridad **escrita por
     Claude** (ahora sí funciona, con el modelo corregido) → Approve & sign

---

## Parte 3 — Toques finales para el CV

- En GitHub, edita el "About" del repo: descripción corta + la URL de Render
  + topics (`solana`, `ai`, `web3`, `anthropic`, `privy`, `hackathon`).
- El README ya explica la arquitectura — es lo primero que mira un
  reclutador técnico.
- `SUBMISSION.md` ya tiene las URLs del repo y del demo.

## Mantenimiento

- Cada `git push` a `main` redespliega automáticamente en Render.
- Plan gratis: la app "duerme" tras ~15 min sin visitas; la primera visita
  tarda ~30–60 s en despertar. Si la muestras en una entrevista, ábrela
  2 minutos antes. :)
- La base SQLite del pasaporte es efímera en Render (se reinicia con cada
  deploy). Para el demo de devnet está bien; si algún día quieres
  persistencia real, el paso natural es Postgres (Neon tiene plan gratis)
  o llamar de verdad al programa Anchor on-chain.
