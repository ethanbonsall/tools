// Uses the existing Homebase Jobs pairing. No message body, tracking link or recipient is sent.
function syncSweList() {
  const props = PropertiesService.getUserProperties();
  const key = props.getProperty("key");
  if (!key) return;
  const messages = Gmail.Users.Messages.list("me", {
    q: "from:noreply@swelist.com newer_than:7d",
    maxResults: 15,
    fields: "messages/id"
  })?.messages || [];
  for (const m of messages) {
    const flag = "swe_" + m.id;
    if (props.getProperty(flag) === "done") continue;
    const msg = Gmail.Users.Messages.get("me", m.id, {format:"full"});
    const sender = msg.payload.headers.find(h => h.name.toLowerCase() === "from").value;
    if (!/(?:^|<)noreply@swelist\.com>?$/i.test(sender.trim())) continue;
    function html(part) {
      if (part.mimeType === "text/html" && part.body.data)
        return Utilities.newBlob(Utilities.base64DecodeWebSafe(part.body.data)).getDataAsString();
      return (part.parts || []).map(html).join("");
    }
    const text = html(msg.payload);
    const jobs = [];
    const pattern = /<strong[^>]*>([^<]+?):\s*<\/strong>\s*<a[^>]*href=["']https:\/\/simplify\.jobs\/p\/([a-f0-9-]{36})[^"']*["'][^>]*>([^<]+)<\/a>/gi;
    let match;
    while ((match = pattern.exec(text))) jobs.push({id:match[2],company:match[1].trim(),role:match[3].trim().replace(/&amp;/g,"&")});
    if (!jobs.length) continue;
    const received = Utilities.formatDate(new Date(Number(msg.internalDate)), "America/New_York","yyyy-MM-dd");
    for (let i = Number(props.getProperty(flag) || 0); i < jobs.length; i += 6) {
      const res = UrlFetchApp.fetch("https://tclvofuwnfrwbvfsqgly.supabase.co/functions/v1/swelist-inbox", {
        method:"post", contentType:"application/json", followRedirects:false, muteHttpExceptions:true,
        payload: JSON.stringify({key,received,jobs:jobs.slice(i,i+6)})
      });
      if (res.getResponseCode() !== 204) throw Error("SWE List import paused. Will retry.");
      props.setProperty(flag,String(i+6));
    }
    props.setProperty(flag,"done");
  }
}

function installSweList() {
  const old = ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==="syncSweList");
  ScriptApp.newTrigger("syncSweList").timeBased().atHour(17).nearMinute(0).everyDays(1).inTimezone("America/New_York").create();
  old.forEach(t=>ScriptApp.deleteTrigger(t));
}
