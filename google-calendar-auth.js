const GIS_URL = "https://accounts.google.com/gsi/client";
const READ_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";
let loading = null;
let grant = null;
let pending = null;

function googleOAuth() {
  return globalThis.google?.accounts?.oauth2;
}

// Preload after the user has configured an OAuth client, before the sign-in click.
export function prepareCalendarSignIn() {
  if (googleOAuth()?.initTokenClient) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timeout = setTimeout(failed, 20000);
    function failed() {
      clearTimeout(timeout);
      script.remove();
      reject(new Error("Google認証を読み込めませんでした。通信を確認して再試行してください。"));
    }
    script.async = true;
    script.src = GIS_URL;
    script.onerror = failed;
    script.onload = () => {
      if (!googleOAuth()?.initTokenClient) return failed();
      clearTimeout(timeout);
      resolve();
    };
    document.head.append(script);
  }).finally(() => { loading = null; });
  return loading;
}

export function getCalendarAccessToken(clientId) {
  if (grant && Date.now() >= grant.expiresAt) grant = null;
  return grant && grant.clientId === clientId ? grant.token : "";
}

export function clearCalendarAccess() {
  grant = null;
  if (pending) {
    const request = pending;
    pending = null;
    request.reject(new Error("Googleカレンダーの認証を中止しました。"));
  }
}

// Invoke directly in the user's click handler: deferred popup creation is blocked on some phones.
export function authorizeCalendar(clientId) {
  if (typeof clientId !== "string" || !clientId.trim()) {
    return Promise.reject(new Error("GoogleのOAuthクライアントIDを設定してください。"));
  }
  clientId = clientId.trim();
  const token = getCalendarAccessToken(clientId);
  if (token) return Promise.resolve(token);
  if (pending?.clientId === clientId) return pending.promise;
  clearCalendarAccess();
  const oauth = googleOAuth();
  if (!oauth?.initTokenClient) {
    return prepareCalendarSignIn().then(() => {
      throw new Error("Google認証の準備ができました。もう一度、認証ボタンを押してください。");
    });
  }

  const request = { clientId };
  request.promise = new Promise((resolve, reject) => {
    request.resolve = resolve;
    request.reject = reject;
  });
  pending = request;
  function fail(message) {
    if (pending !== request) return;
    pending = null;
    request.reject(new Error(message));
  }
  try {
    const client = oauth.initTokenClient({
      client_id: clientId,
      scope: READ_SCOPE,
      include_granted_scopes: false,
      prompt: "select_account",
      callback(response) {
        if (pending !== request) return;
        const seconds = Number(response?.expires_in);
        const hasReadScope = response?.scope?.split(/\s+/).includes(READ_SCOPE);
        if (response?.error || !hasReadScope || !response.access_token || !Number.isFinite(seconds) || seconds <= 0) {
          fail("カレンダーの閲覧を許可できませんでした。予定が共有されているGoogleアカウントで再試行してください。");
          return;
        }
        pending = null;
        grant = { clientId, token: response.access_token, expiresAt: Date.now() + seconds * 1000 };
        request.resolve(grant.token);
      },
      error_callback(error) {
        if (error?.type === "popup_closed") fail("Google認証画面を閉じました。");
        else if (error?.type === "popup_failed_to_open") fail("Google認証画面を開けませんでした。このサイトのポップアップを許可してください。");
        else fail("Google認証を開始できませんでした。もう一度お試しください。");
      },
    });
    client.requestAccessToken();
  } catch {
    fail("Google認証を開始できませんでした。OAuthクライアントIDと許可されたサイトの設定を確認してください。");
  }
  return request.promise;
}
