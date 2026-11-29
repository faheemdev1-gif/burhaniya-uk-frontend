import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {stripTypeScriptTypes} from 'node:module';
import {createServer} from 'vite';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {MemoryRouter} from 'react-router-dom';
const giftSource=await readFile(new URL('../src/gift-aid.ts',import.meta.url),'utf8');const giftUrl='data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(giftSource)).toString('base64');
const source=(await readFile(new URL('../src/stripe-checkout.ts',import.meta.url),'utf8')).replace("'./gift-aid'",JSON.stringify(giftUrl));const {checkoutTotal,confirmDonation,stripeScriptUrl}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
const donor={firstName:'Test',lastName:'Donor',email:'donor@example.test',phone:'',address:{country:'GB',line1:'1 Example Road',line2:'',city:'London',region:'',postcode:'W2 5ES'}};
const session={id:'cs_test_offline',currency:'gbp',total:{total:{amount:'£25.00',minorUnitsAmount:2500}}};
test('on-page payment saves donor details before confirming with Stripe and keeps Gift Aid home details separate from Stripe billing',async()=>{
 const calls=[],actions={getSession:()=>session,confirm:async body=>{calls.push('confirm');assert.equal(body.billingAddress,undefined);assert.equal(body.email,donor.email);return {type:'success'};}};
 assert.equal(await confirmDonation(actions,async body=>{calls.push('save');assert.equal(body.giftAid,false);assert.deepEqual(body.donor,{email:donor.email});assert.equal(body.submissionId,'private-guest-reference');},'private-guest-reference',donor,false,2500),'cs_test_offline');assert.deepEqual(calls,['save','confirm']);assert.equal(stripeScriptUrl,'https://js.stripe.com/clover/stripe.js');
});
test('saving failure and a mismatched payment total both prevent payment confirmation',async()=>{
 let confirmed=false;const actions={getSession:()=>session,confirm:async()=>{confirmed=true;}};
 await assert.rejects(confirmDonation(actions,async()=>{throw Error('Save failed');},'reference',donor,false,2500),/Save failed/);assert(!confirmed);
 await assert.rejects(confirmDonation(actions,async()=>{},'reference',donor,false,5000),/total changed/);assert(!confirmed);
 assert.throws(()=>checkoutTotal({...session,currency:'usd'},2500),/verified/);
});
test('Stripe card errors are surfaced and never converted to a successful payment',async()=>{
 await assert.rejects(confirmDonation({getSession:()=>session,confirm:async()=>({type:'error',error:{message:'Your card was declined.'}})},async()=>{},'reference',donor,false,2500),/card was declined/);
});
test('donation page renders the reference form structure, six amounts, minimal contact fields and secure payment mount',async()=>{
 const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});const before=globalThis.window;globalThis.window={location:{origin:'http://localhost:5173'}};
 try{
  const {DonatePage}=await vite.ssrLoadModule('/src/pages.tsx');const {ContentProvider}=await vite.ssrLoadModule('/src/ContentContext.tsx');
  const html=renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:['/donate']},React.createElement(ContentProvider,null,React.createElement(DonatePage))));
  for(const text of ['Support Our Cause','Donation summary','Payment contact','Payment details','Donate now','£500.00'])assert(html.includes(text),text);
  assert(html.includes('name="email"'));for(const name of ['firstName','lastName','country','line1','city','postcode','phone'])assert(!html.includes('name="'+name+'"'),name+' must not be requested before Gift Aid');
  assert.equal((html.match(/aria-pressed="false"|aria-pressed="true"/g)||[]).length,6);assert(!html.includes('name="cardNumber"'));assert(!html.includes('name="cvc"'));assert(html.includes('donate-cover'));
 }finally{if(before===undefined)delete globalThis.window;else globalThis.window=before;await vite.close();}
});

test('Gift Aid opt-in submits the versioned declaration but keeps the home address separate from card billing',async()=>{
 let saved;await confirmDonation({getSession:()=>session,confirm:async body=>{assert.equal(body.billingAddress,undefined);return {type:'success'};}},async body=>{saved=body;},'gift-reference',donor,true,2500);
 assert.equal(saved.giftAidVersion,'2026-11-v2');assert.equal(saved.donor.firstName,'Test');assert.equal(saved.donor.address.postcode,'W2 5ES');assert.equal(saved.donor.phone,undefined);
});
test('Gift Aid checkbox reveals only the required declaration details, including overseas declarations',async()=>{
 const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
 try{
  const {GiftAidSection}=await vite.ssrLoadModule('/src/DonationForm.tsx');const props={organisation:'Example Charity',frequency:'once',donor,onSelect(){},onField(){},onAddress(){},t:key=>key};
  const render=extra=>renderToStaticMarkup(React.createElement(GiftAidSection,{...props,...extra}));
  const hidden=render({selected:false});assert(hidden.includes('type="checkbox"'));assert(!hidden.includes(' checked=""'));assert(!hidden.includes('name="firstName"'));assert(hidden.includes('pay the shortfall'));assert(hidden.includes('Example Charity'));
  const shown=render({selected:true});for(const name of ['firstName','lastName','country','line1','postcode'])assert(shown.match(/<(?:input|select)\b[^>]*>/g).some(tag=>tag.includes('name="'+name+'"')&&tag.includes('required=""')),name);assert(!shown.match(/<input\b[^>]*>/g).find(tag=>tag.includes('name="city"')).includes('required=""'));assert(!shown.includes('name="phone"'));
  const overseas=render({selected:true,donor:{...donor,address:{...donor.address,country:'IT'}}});assert(overseas.includes('non-UK donor'));assert(overseas.match(/<input\b[^>]*>/g).find(tag=>tag.includes('name="city"')).includes('required=""'));
  const channel=render({selected:true,donor:{...donor,address:{...donor.address,country:'JE'}}});assert(!channel.includes('name="postcode"'));
 }finally{await vite.close();}
});
