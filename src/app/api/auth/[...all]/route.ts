import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth/serveur";

/** Points d'entrée better-auth (OIDC, session). Protégés par better-auth : state, PKCE, origine, débit. */
export const { GET, POST } = toNextJsHandler(auth);
