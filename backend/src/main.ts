import { AppsScriptPort } from './appsScriptPort';
import { handle, type RouterDeps } from './router';
import { runLocked } from './lock';

function realDeps(): RouterDeps {
  return {
    port: new AppsScriptPort(),
    clientId: PropertiesService.getScriptProperties().getProperty('GOOGLE_CLIENT_ID') ?? '',
    fetchInfo: (token) => {
      const res = UrlFetchApp.fetch(
        'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token),
        { muteHttpExceptions: true },
      );
      if (res.getResponseCode() !== 200) return null;
      return JSON.parse(res.getContentText()) as Record<string, string>;
    },
    nowSec: Math.floor(Date.now() / 1000),
    withLock: <T>(fn: () => T): T => runLocked(LockService.getScriptLock(), fn),
  };
}

(globalThis as unknown as { doPost: (e: { postData: { contents: string } }) => unknown }).doPost = (e) =>
  ContentService.createTextOutput(JSON.stringify(handle(e.postData.contents, realDeps())))
    .setMimeType(ContentService.MimeType.JSON);
