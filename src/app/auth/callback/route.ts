import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const oauthError = searchParams.get('error_description') || searchParams.get('error');
  const rawNext = searchParams.get('next') ?? '/';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/';

  const forwardedHost = request.headers.get('x-forwarded-host');
  const isLocalEnv = process.env.NODE_ENV === 'development';
  const baseUrl =
    !isLocalEnv && forwardedHost ? `https://${forwardedHost}` : origin;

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
