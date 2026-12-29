'use strict';

// Injection is opt-in for this document. No content script, host permission,
// externally connectable API or server runs when Deck2000 opens.
const host='org.deck2000.builder';
function supported(url) {
  const page=new URL(url);
  return page.protocol==='file:' || page.origin==='https://deck2000.org';
}
function badge(tabId,text) {
  return chrome.action.setBadgeText({tabId,text}).catch(()=>{});
}
chrome.action.onClicked.addListener(async tab=>{
  try {
    if (!tab.url || !supported(tab.url)) throw Error('Open Deck2000. For a local checkout, enable file URL access.');
    await badge(tab.id,'');
    await chrome.scripting.executeScript({target:{tabId:tab.id},world:'ISOLATED',files:['bridge.js']});
  } catch (error) {
    await badge(tab.id,'!');
    console.error(error.message);
  }
});

// Open one native port per operation. The sender URL comes from Chrome.
// The host restricts it further to this checkout and opted-in hosted routes.
chrome.runtime.onConnect.addListener(port=>{
  const sender=port.sender;
  if (port.name!==host || sender?.id!==chrome.runtime.id || sender.frameId!==0 ||
      !sender.documentId || !sender.tab || !sender.url || !supported(sender.url)) {
    port.disconnect();
    return;
  }
  const tabId=sender.tab.id,page=new URL(sender.url);
  page.search=page.hash='';
  let native,done=false;
  function finish(reply) {
    if (done) return;
    done=true;
    native?.disconnect();
    badge(tabId,!reply?'':reply.error || reply.problem || reply.success===false?'!':'OK');
    if (reply) port.postMessage(reply);
  }
  port.onDisconnect.addListener(()=>finish());
  port.onMessage.addListener(message=>{
    if (done || native) return;
    try {
      native=chrome.runtime.connectNative(host);
      native.onMessage.addListener(finish);
      native.onDisconnect.addListener(()=>{
        const error=chrome.runtime.lastError;
        finish({error:'Check the Deck2000 Builder installation. '+(error?.message || 'Local helper disconnected.')});
      });
      badge(tabId,'…');
      const operation=message.piCheck===true?{piCheck:true}:message.piTransfer?{piTransfer:message.piTransfer}:
        message.check===true?{check:true}:{request:message.request};
      native.postMessage({url:page.href,session:true,...operation});
    } catch (error) {finish({error:'Cannot start the local helper. '+error.message});}
  });
});
