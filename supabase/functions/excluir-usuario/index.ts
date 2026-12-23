import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const PROTECTED_ADM_EMAILS = new Set([
  "euroclub507@gmail.com",
  "admin@race.com.br",
]);

const SELF_ADMIN_DELETE_ERROR =
  "Não é permitido excluir a conta ADM principal ou o próprio ADM logado.";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isAllowedOrigin(origin: string): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol === "capacitor:" || parsed.protocol === "ionic:") {
      return host === "localhost";
    }
    if (host === "localhost" || host === "127.0.0.1") {
      return true;
    }
    if (parsed.protocol !== "https:") {
      return false;
    }
    return (
      host === "www.raceindaiatuba.com.br" ||
      host === "raceindaiatuba.com.br" ||
      host.endsWith(".github.io") ||
      host.endsWith(".run.app")
    );
  } catch {
    return false;
  }
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (isAllowedOrigin(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function jsonResponse(
  req: Request,
  payload: Record<string, unknown>,
  status = 200
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json",
    },
  });
}

function isMissingTableErr(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string };
  const code = String(e.code || "").toUpperCase();
  const msg = String(e.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    (msg.includes("relation") && msg.includes("does not exist")) ||
    msg.includes("could not find the table") ||
    msg.includes("schema cache")
  );
}

function isMissingColumnErr(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string };
  const code = String(e.code || "").toUpperCase();
  const msg = String(e.message || "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    (msg.includes("column") && msg.includes("does not exist")) ||
    msg.includes("could not find the")
  );
}

function isAdminTipo(rawTipo: unknown): boolean {
  const t = String(rawTipo || "").trim().toLowerCase();
  return t === "adm" || t === "admin" || t === "administrador";
}

function escapeIlikeExact(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

function normalizeReferralCode(code?: unknown): string {
  return String(code || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function parseReferralLinkChavePix(chavePix?: string | null): {
  indicatedId: string;
  code: string;
  email: string;
} {
  const raw = String(chavePix || "").trim();
  let indicatedId = "";
  let code = "";
  let email = "";
  if (!raw) return { indicatedId, code, email };

  for (const part of raw.split("|")) {
    const p = part.trim();
    if (p.startsWith("IND:")) {
      indicatedId = p.slice(4).trim();
    } else if (p.startsWith("COD:")) {
      code = p.slice(4).trim().toUpperCase();
    } else if (p.startsWith("EM:")) {
      email = p.slice(3).trim().toLowerCase();
    }
  }
  return { indicatedId, code, email };
}

function buildReferralLinkFilenames(
  targetId: number | null,
  targetEmail: string
): string[] {
  const paths: string[] = [];
  if (targetId !== null) {
    paths.push(`referrals/links/u_${targetId}.json`);
  }
  if (targetEmail) {
    const safeEmail = targetEmail
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "_");
    if (safeEmail) {
      paths.push(`referrals/links/e_${safeEmail}.json`);
    }
  }
  return Array.from(new Set(paths));
}

function isInternalReferralMetaRow(p: Record<string, unknown>): boolean {
  const st = String(p?.status || "").trim().toLowerCase();
  return st === "codigo_indicacao" || st === "indicacao_vinculo";
}

function isProtectedEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  return Boolean(clean && PROTECTED_ADM_EMAILS.has(clean));
}

async function findUsuarioByIdentifiers(
  adminClient: ReturnType<typeof createClient>,
  opts: {
    numericId: number | null;
    email: string;
    login: string;
    authUid: string;
  }
): Promise<Record<string, unknown> | null> {
  if (opts.numericId !== null) {
    const { data, error } = await adminClient
      .from("usuarios")
      .select("*")
      .eq("id", opts.numericId)
      .limit(1);
    if (!error && Array.isArray(data) && data.length > 0) {
      return data[0] as Record<string, unknown>;
    }
  }

  if (opts.authUid && UUID_REGEX.test(opts.authUid)) {
    const { data, error } = await adminClient
      .from("usuarios")
      .select("*")
      .eq("auth_uid", opts.authUid)
      .limit(1);
    if (!error && Array.isArray(data) && data.length > 0) {
      return data[0] as Record<string, unknown>;
    }
  }

  const candidates = Array.from(
    new Set([opts.email, opts.login].filter(Boolean))
  );
  for (const val of candidates) {
    const escaped = escapeIlikeExact(val);
    for (const col of ["email", "e-mail", "login"]) {
      const { data, error } = await adminClient
        .from("usuarios")
        .select("*")
        .ilike(col, escaped)
        .limit(1);
      if (error) {
        if (isMissingColumnErr(error)) continue;
        continue;
      }
      if (Array.isArray(data) && data.length > 0) {
        return data[0] as Record<string, unknown>;
      }
    }
  }

  return null;
}

async function checkUsuarioStillExists(
  adminClient: ReturnType<typeof createClient>,
  opts: {
    targetId: number | null;
    targetEmail: string;
    targetAuthUid: string;
  }
): Promise<{ exists: boolean; error?: string }> {
  if (opts.targetId !== null) {
    const { data, error } = await adminClient
      .from("usuarios")
      .select("id")
      .eq("id", opts.targetId)
      .limit(1);
    if (error) return { exists: false, error: error.message };
    if (Array.isArray(data) && data.length > 0) return { exists: true };
  }

  if (opts.targetAuthUid && UUID_REGEX.test(opts.targetAuthUid)) {
    const { data, error } = await adminClient
      .from("usuarios")
      .select("id")
      .eq("auth_uid", opts.targetAuthUid)
      .limit(1);
    if (error && !isMissingColumnErr(error)) {
      return { exists: false, error: error.message };
    }
    if (Array.isArray(data) && data.length > 0) return { exists: true };
  }

  if (opts.targetEmail) {
    const escaped = escapeIlikeExact(opts.targetEmail);
    for (const col of ["email", "e-mail"]) {
      const { data, error } = await adminClient
        .from("usuarios")
        .select("id")
        .ilike(col, escaped)
        .limit(1);
      if (error) {
        if (isMissingColumnErr(error)) continue;
        return { exists: false, error: error.message };
      }
      if (Array.isArray(data) && data.length > 0) return { exists: true };
    }
  }

  return { exists: false };
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }

  if (req.method !== "POST") {
    return jsonResponse(
      req,
      { success: false, error: "Método não permitido." },
      405
    );
  }

  const supabaseUrl = (Deno.env.get("SUPABASE_URL") || "").trim();
  const serviceRoleKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "")
    .trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(
      req,
      {
        success: false,
        usuariosDeleted: false,
        authDeleted: false,
        error:
          "Secret SUPABASE_SERVICE_ROLE_KEY não configurada na Edge Function excluir-usuario.",
      },
      500
    );
  }

  const authHeader = (req.headers.get("authorization") || "").trim();
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!bearerToken) {
    return jsonResponse(
      req,
      {
        success: false,
        usuariosDeleted: false,
        authDeleted: false,
        error: "Sessão ADM não autenticada.",
      },
      401
    );
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  // 1. Verifica JWT real do chamador no Supabase Auth
  const { data: callerAuthData, error: callerAuthError } =
    await adminClient.auth.getUser(bearerToken);
  if (callerAuthError || !callerAuthData?.user) {
    return jsonResponse(
      req,
      {
        success: false,
        usuariosDeleted: false,
        authDeleted: false,
        error: "Token inválido ou expirado. Faça login novamente como ADM.",
      },
      401
    );
  }

  const callerUser = callerAuthData.user;
  const callerUid = String(callerUser.id || "").trim();
  const callerEmail = String(callerUser.email || "").trim().toLowerCase();
  // Confia apenas em app_metadata (editável só pelo servidor) ou na tabela usuarios
  const callerAppRole = String(callerUser.app_metadata?.role || "")
    .trim()
    .toLowerCase();

  const callerRow = await findUsuarioByIdentifiers(adminClient, {
    numericId: null,
    email: callerEmail,
    login: callerEmail,
    authUid: callerUid,
  });
  const callerUsuarioId =
    callerRow?.id !== undefined && callerRow?.id !== null
      ? Number(callerRow.id)
      : null;

  const isCallerAdmin =
    callerAppRole === "admin" ||
    callerAppRole === "adm" ||
    callerAppRole === "administrador" ||
    isProtectedEmail(callerEmail) ||
    isAdminTipo(callerRow?.tipo);

  if (!isCallerAdmin) {
    return jsonResponse(
      req,
      {
        success: false,
        usuariosDeleted: false,
        authDeleted: false,
        error: "Acesso negado: apenas ADM logado pode excluir cadastros.",
      },
      403
    );
  }

  // 2. Valida payload
  let body: {
    id?: string | number | null;
    email?: string | null;
    login?: string | null;
    authUid?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    return jsonResponse(
      req,
      {
        success: false,
        usuariosDeleted: false,
        authDeleted: false,
        error: "Corpo da requisição inválido.",
      },
      400
    );
  }

  const rawId = body?.id !== undefined && body?.id !== null
    ? String(body.id).trim()
    : "";
  const numericId = /^\d+$/.test(rawId) ? Number(rawId) : null;
  const inputEmail = String(body?.email || "").trim().toLowerCase();
  const inputLogin = String(body?.login || "").trim().toLowerCase();
  const inputAuthUid = String(body?.authUid || "").trim();
  const validInputAuthUid = UUID_REGEX.test(inputAuthUid) ? inputAuthUid : "";

  if (
    numericId === null &&
    !inputEmail &&
    !inputLogin &&
    !validInputAuthUid
  ) {
    return jsonResponse(
      req,
      {
        success: false,
        usuariosDeleted: false,
        authDeleted: false,
        error: "Informe o usuário a ser excluído.",
      },
      400
    );
  }

  // 3. Busca dados completos do alvo em public.usuarios
  const targetRow = await findUsuarioByIdentifiers(adminClient, {
    numericId,
    email: inputEmail,
    login: inputLogin,
    authUid: validInputAuthUid,
  });

  const targetId =
    targetRow?.id !== undefined && targetRow?.id !== null
      ? Number(targetRow.id)
      : numericId;
  const targetEmail = String(
    targetRow?.["e-mail"] || targetRow?.email || inputEmail || ""
  )
    .trim()
    .toLowerCase();
  const targetLogin = String(targetRow?.login || inputLogin || "")
    .trim()
    .toLowerCase();
  const rawTargetAuthUid = String(targetRow?.auth_uid || validInputAuthUid || "")
    .trim();
  const targetAuthUid = UUID_REGEX.test(rawTargetAuthUid)
    ? rawTargetAuthUid
    : "";
  const targetIsAdmin = isAdminTipo(targetRow?.tipo);

  // 4. Bloqueio absoluto da conta ADM principal e autoexclusão
  if (
    isProtectedEmail(targetEmail) ||
    isProtectedEmail(inputEmail) ||
    isProtectedEmail(targetLogin) ||
    (targetId === 33 && targetIsAdmin) ||
    (callerUsuarioId !== null && targetId !== null && targetId === callerUsuarioId) ||
    (targetAuthUid && callerUid && targetAuthUid === callerUid) ||
    (callerEmail &&
      (targetEmail === callerEmail || targetLogin === callerEmail))
  ) {
    return jsonResponse(
      req,
      {
        success: false,
        selfDelete: true,
        usuariosDeleted: false,
        authDeleted: false,
        error: SELF_ADMIN_DELETE_ERROR,
      },
      400
    );
  }

  try {
    // 5. ORDEM 1: Apagar indicações e dados ligados ao usuário nas tabelas do app
    const storagePathsToRemove: string[] = [
      ...buildReferralLinkFilenames(targetId, targetEmail),
    ];
    if (targetRow?.codigo_indicacao) {
      const code = normalizeReferralCode(targetRow.codigo_indicacao);
      if (code) storagePathsToRemove.push(`referrals/codes/${code}.json`);
    }

    // 5a. pagamentos (bônus de indicação, vínculos de código, pagamentos ligados ao usuário)
    {
      const { data: allPayRows, error: payReadErr } = await adminClient
        .from("pagamentos")
        .select("*");

      if (payReadErr && !isMissingTableErr(payReadErr)) {
        return jsonResponse(
          req,
          {
            success: false,
            usuariosDeleted: false,
            authDeleted: false,
            error: `Erro ao consultar pagamentos/indicações: ${payReadErr.message}`,
          },
          500
        );
      }

      const matchingPayIds: number[] = [];
      for (const p of (allPayRows || []) as Array<Record<string, unknown>>) {
        const pIdMotoristaStr =
          p.id_motorista !== undefined && p.id_motorista !== null
            ? String(p.id_motorista).trim()
            : "";
        const pIdMotorista =
          pIdMotoristaStr && /^\d+$/.test(pIdMotoristaStr)
            ? Number(pIdMotoristaStr)
            : null;
        const pEmailMotorista = String(p.email_motorista || "")
          .trim()
          .toLowerCase();
        const pChavePix = String(p.chave_pix || "").trim();
        const pComp = String(p.comprovante_url || "").toLowerCase();
        const pStatus = String(p.status || "").trim().toLowerCase();

        const isPayeeMatch =
          (targetId !== null &&
            (pIdMotorista === targetId || pIdMotoristaStr === String(targetId))) ||
          (targetEmail !== "" && pEmailMotorista === targetEmail);

        const isIndicatedBonusMatch =
          (String(p.tipo || "").toLowerCase() === "bonus_indicacao" ||
            pChavePix.startsWith("INDICADO")) &&
          ((targetId !== null &&
            (pChavePix === `INDICADO:${targetId}` ||
              pComp.includes(`"indicatedid":"${targetId}"`))) ||
            (targetEmail !== "" &&
              (pChavePix === `INDICADO_EMAIL:${targetEmail}` ||
                pComp.includes(targetEmail))));

        const parsedLink = isInternalReferralMetaRow(p)
          ? parseReferralLinkChavePix(pChavePix)
          : null;
        const isInternalReferralMatch = Boolean(
          parsedLink &&
            ((targetId !== null &&
              parsedLink.indicatedId === String(targetId)) ||
              (targetEmail !== "" && parsedLink.email === targetEmail))
        );

        if (isPayeeMatch || isIndicatedBonusMatch || isInternalReferralMatch) {
          if (p.id !== undefined && p.id !== null) {
            matchingPayIds.push(Number(p.id));
          }
          if (
            pStatus === "codigo_indicacao" &&
            targetId !== null &&
            pIdMotoristaStr === String(targetId) &&
            pChavePix
          ) {
            const cleanCode = normalizeReferralCode(pChavePix);
            if (cleanCode) {
              storagePathsToRemove.push(`referrals/codes/${cleanCode}.json`);
            }
          }
          // Estorna bônus já pago ao indicante caso o usuário excluído fosse um indicado
          if (
            isIndicatedBonusMatch &&
            ["pago", "pago_sexta", "paid", "approved"].includes(pStatus)
          ) {
            const val = Number(p.valor || 0);
            if (val > 0 && pIdMotorista !== null && pIdMotorista !== targetId) {
              const { data: refRows } = await adminClient
                .from("usuarios")
                .select("id, saldo")
                .eq("id", pIdMotorista)
                .limit(1);
              const refUser = refRows?.[0] as
                | { id: number; saldo?: number }
                | undefined;
              if (refUser) {
                const nextSaldo = Number(
                  Math.max(0, Number(refUser.saldo || 0) - val).toFixed(2)
                );
                await adminClient
                  .from("usuarios")
                  .update({ saldo: nextSaldo })
                  .eq("id", refUser.id);
              }
            }
          }
        }
      }

      if (matchingPayIds.length > 0) {
        const { error: delPayErr } = await adminClient
          .from("pagamentos")
          .delete()
          .in("id", matchingPayIds);
        if (
          delPayErr &&
          !isMissingTableErr(delPayErr) &&
          !isMissingColumnErr(delPayErr)
        ) {
          return jsonResponse(
            req,
            {
              success: false,
              usuariosDeleted: false,
              authDeleted: false,
              error: `Erro ao excluir indicações/pagamentos: ${delPayErr.message}`,
            },
            500
          );
        }
      }
    }

    // Remove arquivos públicos de indicação no Storage (best-effort)
    if (storagePathsToRemove.length > 0) {
      try {
        await adminClient.storage
          .from("avatars")
          .remove(Array.from(new Set(storagePathsToRemove)));
      } catch {
        // Ignora erro de arquivo ausente no Storage
      }
    }

    // 5b. avaliacoes
    if (targetEmail) {
      const escapedEmail = escapeIlikeExact(targetEmail);
      for (const col of ["email_passageiro", "email_motorista"]) {
        const { error } = await adminClient
          .from("avaliacoes")
          .delete()
          .ilike(col, escapedEmail);
        if (error && isMissingTableErr(error)) break;
        if (error && !isMissingColumnErr(error)) {
          return jsonResponse(
            req,
            {
              success: false,
              usuariosDeleted: false,
              authDeleted: false,
              error: `Erro ao excluir avaliações: ${error.message}`,
            },
            500
          );
        }
      }
    }
    if (targetAuthUid) {
      for (const col of ["passageiro_id", "motorista_id"]) {
        const { error } = await adminClient
          .from("avaliacoes")
          .delete()
          .eq(col, targetAuthUid);
        if (error && isMissingTableErr(error)) break;
        if (error && !isMissingColumnErr(error)) {
          return jsonResponse(
            req,
            {
              success: false,
              usuariosDeleted: false,
              authDeleted: false,
              error: `Erro ao excluir avaliações (UID): ${error.message}`,
            },
            500
          );
        }
      }
    }

    // 5c. corridas
    {
      const table = "corridas";
      let tableMissing = false;
      if (targetId !== null) {
        for (const col of [
          "usuario_id",
          "passageiro_id",
          "id_passageiro",
          "motorista_id",
          "id_motorista",
        ]) {
          const { error } = await adminClient
            .from(table)
            .delete()
            .eq(col, targetId);
          if (error) {
            if (isMissingTableErr(error)) {
              tableMissing = true;
              break;
            }
            if (isMissingColumnErr(error)) continue;
            return jsonResponse(
              req,
              {
                success: false,
                usuariosDeleted: false,
                authDeleted: false,
                error: `Erro ao excluir corridas (${table}): ${error.message}`,
              },
              500
            );
          }
        }
      }

      if (!tableMissing) {
        const emailValues = Array.from(
          new Set([targetEmail, targetLogin].filter(Boolean))
        );
        for (const emVal of emailValues) {
          const escaped = escapeIlikeExact(emVal);
          for (const col of ["email_passageiro", "email_motorista"]) {
            const { error } = await adminClient
              .from(table)
              .delete()
              .ilike(col, escaped);
            if (error) {
              if (isMissingTableErr(error)) {
                tableMissing = true;
                break;
              }
              if (isMissingColumnErr(error)) continue;
              return jsonResponse(
                req,
                {
                  success: false,
                  usuariosDeleted: false,
                  authDeleted: false,
                  error: `Erro ao excluir corridas (${table}): ${error.message}`,
                },
                500
              );
            }
          }
          if (tableMissing) break;
        }
      }
    }

    // 5d. motoristas
    if (targetEmail) {
      const { error } = await adminClient
        .from("motoristas")
        .delete()
        .ilike("email", escapeIlikeExact(targetEmail));
      if (error && !isMissingTableErr(error) && !isMissingColumnErr(error)) {
        return jsonResponse(
          req,
          {
            success: false,
            usuariosDeleted: false,
            authDeleted: false,
            error: `Erro ao excluir dados de motorista: ${error.message}`,
          },
          500
        );
      }
    }
    if (targetAuthUid) {
      const { error } = await adminClient
        .from("motoristas")
        .delete()
        .eq("usuario_id", targetAuthUid);
      if (error && !isMissingTableErr(error) && !isMissingColumnErr(error)) {
        return jsonResponse(
          req,
          {
            success: false,
            usuariosDeleted: false,
            authDeleted: false,
            error: `Erro ao excluir dados de motorista (UID): ${error.message}`,
          },
          500
        );
      }
    }

    // 6. ORDEM 2: Apagar registro na tabela public.usuarios
    if (targetId !== null) {
      const { error } = await adminClient
        .from("usuarios")
        .delete()
        .eq("id", targetId);
      if (error) {
        return jsonResponse(
          req,
          {
            success: false,
            usuariosDeleted: false,
            authDeleted: false,
            error: `Erro ao excluir da tabela usuarios: ${error.message}`,
          },
          500
        );
      }
    }
    if (targetAuthUid) {
      const { error } = await adminClient
        .from("usuarios")
        .delete()
        .eq("auth_uid", targetAuthUid);
      if (error && !isMissingColumnErr(error)) {
        return jsonResponse(
          req,
          {
            success: false,
            usuariosDeleted: false,
            authDeleted: false,
            error: `Erro ao excluir da tabela usuarios (UID): ${error.message}`,
          },
          500
        );
      }
    }
    if (targetEmail) {
      const escapedEmail = escapeIlikeExact(targetEmail);
      for (const col of ["email", "e-mail"]) {
        const { error } = await adminClient
          .from("usuarios")
          .delete()
          .ilike(col, escapedEmail);
        if (error && !isMissingColumnErr(error)) {
          return jsonResponse(
            req,
            {
              success: false,
              usuariosDeleted: false,
              authDeleted: false,
              error: `Erro ao excluir da tabela usuarios (${col}): ${error.message}`,
            },
            500
          );
        }
      }
    }

    const postUsuarioCheck = await checkUsuarioStillExists(adminClient, {
      targetId,
      targetEmail,
      targetAuthUid,
    });
    if (postUsuarioCheck.error || postUsuarioCheck.exists) {
      return jsonResponse(
        req,
        {
          success: false,
          usuariosDeleted: false,
          authDeleted: false,
          error:
            postUsuarioCheck.error ||
            "O registro ainda permanece na tabela usuarios após tentar excluir.",
        },
        500
      );
    }

    // 7. ORDEM 3: Apagar usuário no Supabase Authentication com auth.admin.deleteUser
    let resolvedAuthUid = targetAuthUid;
    let resolvedAuthEmail = targetEmail;

    if (resolvedAuthUid) {
      const { data: userById, error: getByIdErr } =
        await adminClient.auth.admin.getUserById(resolvedAuthUid);
      if (getByIdErr) {
        const msg = String(getByIdErr.message || "").toLowerCase();
        if (msg.includes("not found") || getByIdErr.status === 404) {
          resolvedAuthUid = "";
        } else {
          return jsonResponse(
            req,
            {
              success: false,
              usuariosDeleted: true,
              authDeleted: false,
              error: `Excluído da tabela usuarios, mas erro ao verificar no Supabase Authentication: ${getByIdErr.message}`,
            },
            500
          );
        }
      } else if (userById?.user) {
        resolvedAuthEmail = String(
          userById.user.email || resolvedAuthEmail
        )
          .trim()
          .toLowerCase();
      }
    }

    if (!resolvedAuthUid && targetEmail) {
      const perPage = 1000;
      for (let page = 1; page <= 20; page++) {
        const { data: listData, error: listErr } =
          await adminClient.auth.admin.listUsers({ page, perPage });
        if (listErr) {
          return jsonResponse(
            req,
            {
              success: false,
              usuariosDeleted: true,
              authDeleted: false,
              error: `Excluído da tabela usuarios, mas erro ao localizar no Supabase Authentication: ${listErr.message}`,
            },
            500
          );
        }
        const users = listData?.users || [];
        const match = users.find(
          (u) => String(u.email || "").trim().toLowerCase() === targetEmail
        );
        if (match?.id) {
          resolvedAuthUid = String(match.id);
          resolvedAuthEmail = String(match.email || targetEmail)
            .trim()
            .toLowerCase();
          break;
        }
        if (users.length < perPage) break;
      }
    }

    if (resolvedAuthUid) {
      // Proteção final antes de chamar auth.admin.deleteUser
      if (
        isProtectedEmail(resolvedAuthEmail) ||
        resolvedAuthUid === callerUid
      ) {
        return jsonResponse(
          req,
          {
            success: false,
            selfDelete: true,
            usuariosDeleted: true,
            authDeleted: false,
            error: SELF_ADMIN_DELETE_ERROR,
          },
          400
        );
      }

      const { error: deleteAuthErr } =
        await adminClient.auth.admin.deleteUser(resolvedAuthUid);
      if (deleteAuthErr) {
        return jsonResponse(
          req,
          {
            success: false,
            usuariosDeleted: true,
            authDeleted: false,
            error: `Excluído da tabela usuarios, mas erro ao excluir no Supabase Authentication: ${deleteAuthErr.message}`,
          },
          500
        );
      }

      return jsonResponse(req, {
        success: true,
        usuariosDeleted: true,
        authDeleted: true,
      });
    }

    // Não existe registro correspondente em auth.users (listUsers concluiu sem erro)
    return jsonResponse(req, {
      success: true,
      usuariosDeleted: true,
      authDeleted: true,
      authAlreadyAbsent: true,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Erro interno ao excluir usuário no Supabase.";
    return jsonResponse(
      req,
      {
        success: false,
        usuariosDeleted: false,
        authDeleted: false,
        error: message,
      },
      500
    );
  }
});
