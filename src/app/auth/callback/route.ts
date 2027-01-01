import { NextResponse } from 'next/server';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const oauthError = searchParams.get('error_description') || searchParams.get('error');
  const rawNext = searchParams.get('next') ?? '/';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/';

  const forwardedHost = request.headers.get('x-forwarded-host');
  const isLocalEnv = process.env.NODE_ENV === 'development';
  const originHost = new URL(origin).host;
  const siteHost = process.env.NEXT_PUBLIC_SITE_URL
    ? (() => {
        try {
          return new URL(process.env.NEXT_PUBLIC_SITE_URL).host;
        } catch {
          return null;
        }
      })()
    : null;
  const allowedHosts = new Set([originHost, ...(siteHost ? [siteHost] : [])]);
  const safeForwardedHost =
    !isLocalEnv && forwardedHost && allowedHosts.has(forwardedHost) ? forwardedHost : null;
  const baseUrl = safeForwardedHost ? `https://${safeForwardedHost}` : origin;

  if (oauthError) {
    return NextResponse.redirect(
      `${baseUrl}/?auth_error=${encodeURIComponent(oauthError.slice(0, 180))}`
    );
  }

  if (code) {
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        const mode = searchParams.get('mode') ?? 'login';
        if (mode === 'login' && user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('user_id')
            .eq('user_id', user.id)
            .maybeSingle();

          if (!profile) {
            await supabase.auth.signOut();
            const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
            const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
            if (rawUrl && serviceRoleKey) {
              const url = rawUrl.replace(/\/rest\/v1\/?$/, '');
              const admin = createSupabaseAdmin(url, serviceRoleKey, {
                auth: { autoRefreshToken: false, persistSession: false },
              });
              await admin.auth.admin.deleteUser(user.id).catch(() => null);
            }
            return NextResponse.redirect(
              `${baseUrl}/?auth_error=${encodeURIComponent('No account found for this Google email. Please switch to Register to create one.')}`
            );
          }
        }
        return NextResponse.redirect(`${baseUrl}${next}`);
      }
      return NextResponse.redirect(
        `${baseUrl}/?auth_error=${encodeURIComponent(error.message.slice(0, 180))}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Callback server error';
      return NextResponse.redirect(
        `${baseUrl}/?auth_error=${encodeURIComponent(msg.slice(0, 180))}`
      );
    }
  }

  return NextResponse.redirect(
    `${baseUrl}/?auth_error=${encodeURIComponent('Missing OAuth code in callback')}`
  );
}
