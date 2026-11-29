export const giftAidVersion='2026-11-v2';
export type DonorFormState={firstName:string;lastName:string;email:string;phone:string;address:{country:string;line1:string;line2:string;city:string;region:string;postcode:string}};
export function giftAidDeclaration(charity:string,frequency:string){return `I want ${charity} to claim Gift Aid on ${frequency==='monthly'?'this donation and future donations under this monthly instruction':'this donation'}. I am a UK taxpayer. I understand that if my UK Income Tax and Capital Gains Tax for the tax year do not cover all Gift Aid claimed on my donations, I must pay the shortfall. I will tell the charity if my name, home address or tax circumstances change.`;}
// Never submit hidden name/address fields after the donor unticks Gift Aid.
export function donationDonor(donor:DonorFormState,giftAid:boolean){return giftAid?{firstName:donor.firstName,lastName:donor.lastName,email:donor.email.trim(),address:{...donor.address}}:{email:donor.email.trim()};}
