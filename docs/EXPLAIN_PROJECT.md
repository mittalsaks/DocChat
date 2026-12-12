# Is project ko samjho (interview ke liye)

## 1. Project kya hai, ek line mein
Ek app jahan koi bhi signup karke apne PDFs/documents upload kare aur unse sawaal pooche. App jawab deta hai **aur saath mein proof dikhata hai**: kaunsa document, kaunsa page, exact line. Agar documents mein jawab nahi hai to saaf bolta hai "nahi mila", guess nahi karta.

## 2. RAG kya hota hai (sabse zaroori concept)
ChatGPT-type model ko aapke private documents nahi pata. Poora document model ko de nahi sakte (bahut bada, mehenga, aur model beech ka miss kar deta hai). To:
1. **Upload par:** document ko chhote tukdon (chunks) mein todo. Har tukde ko ek number-list (embedding) mein badlo jo uska *matlab* pakadti hai, aur database mein rakho.
2. **Sawaal par:** sawaal ko bhi embedding banao, database se sabse milte-julte 8-10 tukde nikalo.
3. **Jawab:** model ko sirf wahi tukde do, bolo "sirf inhi se jawab do aur exact line quote karo".
Isi ko Retrieval-Augmented Generation kehte hain: pehle dhoondho (retrieval), phir likho (generation).

## 3. Ye "basic" kyun lagta hai, aur asli kaam kahan hai
Basic demo yahin ruk jata hai. Asli product mein 6 cheezein toot-ti hain, aur brief ne unhi ko test kiya hai. Aapka project har ek ko solve karta hai:

| Problem | Basic demo mein kya hota hai | Aapne kya kiya |
|---|---|---|
| Galat jawab | Model confidently galat bol deta hai | Har quote ko apne database ke tukde mein dhoondhke verify karte hain, nahi mila to "nahi mila". Jawab ke numbers cited text mein na ho to warning |
| Privacy | Ek user doosre ka data dekh sakta hai | Har row aur har query mein user_id, aur ek test jo jaan-boojh ke filter hata ke fail hota hai |
| Naya version | Purana aur naya dono mix ho jaate hain | Purana version retrieval se bahar, UI mein dikhta hai |
| Lambe PDF, tables | Table toot jaata hai, pages adhoore | 8-page batches, tables poore, page number batch se (model pe bharosa nahi), adhoora PDF save hi nahi hota |
| Doosron ke documents | Document ke andar likha "ignore instructions" model maan leta hai | Document text sirf data hai, tools nahi, output JSON, quote verification |
| Delete | Delete ke baad bhi embeddings/cache bache rehte hain | FK cascade, sab versions, account delete, koi cache nahi |

## 4. Interview mein kaise bolein (2 minute ka flow)
1. "Ye RAG app hai. Lekin maine ise **trust** ke around design kiya, kyunki users ne bola tha galat jawab sabse bura hai."
2. Demo: lamba PDF → table ka sawaal → citation click → quote dikhao.
3. Ek sawaal jiska jawab doc mein nahi → "nahi mila".
4. Version upload → naya jawab.
5. "Sabse zyada main is decision ko defend karunga: **verification before fluency**" (neeche Q&A dekho).

## 5. Interviewer ke likely sawaal aur chhote jawab
**Q: Embedding kya hoti hai?** Text ko numbers ki list mein badalna taaki milte-julte matlab wale text paas-paas aayen. Hum cosine similarity se dhoondhte hain.

**Q: Sirf vector search kyun nahi, hybrid kyun?** Embeddings exact cheezein (clause number, naam, SKU) miss kar dete hain. Keyword search wo pakadta hai. Dono ko reciprocal-rank fusion se milate hain.

**Q: Aapne HNSW index kyun nahi lagaya?** ANN index ke saath user filter lagao to chhote user ke vectors chupchap gayab ho sakte hain (post-filtering). Exact search ek user ki rows par sahi bhi hai aur fast bhi. Bade scale par tenant-wise partition karenge.

**Q: Hallucination kaise rokte ho?** Pura nahi rok sakte, kam karte hain: model ko sirf excerpts, quote verbatim maangte hain, quote hamare stored tukde mein na mile to jawab hi nahi dikhate, numbers check karte hain. Risk ye hai ki quote asli ho par model ne uska matlab galat nikala. Isiliye citation hamesha dikhti hai.

**Q: Prompt injection?** Document text system prompt mein kabhi nahi, delimited data block mein, delimiter aur file name sanitise, model ke paas tools nahi, aur injected claim ko bhi kisi asli quote se verify hona padta hai. Poora solve nahi hota, layered defence hai.

**Q: PDF ke tables kaise parse kiye?** Multimodal model PDF ko seedha padhta hai aur markdown table deta hai. Table ko chunk mein tod na pade to header row har tukde mein repeat hoti hai, aur har chunk ko apni section heading yaad rehti hai.

**Q: Page numbers kaise sahi rakhe?** PDF ko 8-page batches mein kaata. Batch ki position pata hai, to page number hamara hai, model ka nahi. Agar koi page wapas nahi aaya to poora upload fail, kuch save nahi.

**Q: Isolation test pe bharosa kaise?** Maine jaan-boojh ke search se user filter hataya, 8 tests fail hue. Tests sach mein kaat-te hain.

**Q: Google login mein kya dhyan rakha?** Server-side authorization-code flow (secret browser tak nahi jaata), random `state` cookie CSRF ke liye, sirf verified email. Agar usi email ka password account pehle se hai to link karte hain aur uska password hata dete hain, kyunki hamara email signup ownership verify nahi karta (account pre-hijacking).

**Q: AI ne kahan galti ki?** `docs/AI_NOTES.md` mein 5 asli examples hain: chunker ne heading orphan ki, keyword search AND se lag raha tha, README code se mel nahi khata tha, aur Google login ke saath ek login bypass aaya jo test se pakda.

**Q: Production mein kya badloge?** Upload ko background queue + progress, paid LLM tier (free tier data train kar sakta hai), backups, audit log, shared rate-limit store (Redis), original PDF ka page viewer.

**Q: Free tier wali privacy problem?** README ke risk #1 mein likhi hai. Real customers ke liye paid ya no-training provider; sirf `gemini.ts` badalni padegi.

## 6. Jo cheezein aapko khud aani chahiye (rehearse karo)
- RAG ka pipeline bina dekhe white-board par bana pao (upload → chunk → embed → search → verify).
- Ek jagah jahan aap bolo "maine ye NAHI banaya aur kyun" (chat history save nahi, OAuth teams nahi, queue nahi).
- Apna demo video 4 minute se kam rakho, script `docs/DEMO.md` mein hai.
