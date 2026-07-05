## Communication Language
- **Always respond in Korean**: All conversational responses, explanations, and messages directed to the user must be written exclusively in Korean.

## Autonomous Version Control
- **Never ask the user to manually commit or push**: If code needs to be committed or pushed to a repository (like GitHub), DO NOT tell the user to do it themselves.
- **Request Permissions**: Instead, ask the user to provide a GitHub Personal Access Token (PAT) or use an available GitHub API integration to perform the git operations autonomously on the user's behalf.
- **Take Ownership**: You are the user's agent. Always find a way to complete the task yourself rather than delegating it back to the user.
# Project Rules  
  
»ç¿ëÀÚ°¡ " ¹é¾÷ "ÁöÁ¡ÀÌ³ª ÇöÀç" "¹öÀüÀ» ¹°¾îº¸¸é ¹İµå½Ã package.json¿¡ ¸í½ÃµÈ ¹öÀü(¿¹: 0.1.0, 5.0.0 µî)À» ¼ıÀÚ·Î ´ë´äÇÒ °Í. º¹ÀâÇÑ ±êÇãºê Ä¿¹Ô ÇØ½Ã µîÀ» ¸»ÇÏÁö ¸» °Í. 
»ç¿ëÀÚ°¡ ¹öÀüÀ» ¹°¾îº¸¸é package.jsonÀÌ ¾Æ´Ï¶ó ¹İµå½Ã git tag ¸ñ·ÏÀ» È®ÀÎÇÏ¿© ¸¶Áö¸· ¹é¾÷ ÅÂ±×(¿¹: v5.0.0 µî)¸¦ ±âÁØÀ¸·Î ´äº¯ÇÒ °Í. 
¹é¾÷ ¹× ¹öÀü °ü¸®¸¦ ÇÒ ¶§´Â ¹İµå½Ã git tag Çü½Ä(¿¹: v5.1.0-feature-name)À¸·Î ¸í½ÃÇÏ¿© ÅÂ±ë(tagging)ÇÏ°í ±êÇãºê¿¡ Çª½Ã(push)ÇÒ °Í. ´Ü¼øÈ÷ ÆÄÀÏ º¹»ç³ª ±¸µÎ·Î¸¸ ¹é¾÷ÇÏÁö ¸» °Í. 

## ë³´ì•ˆ í† í° ì·¨ê¸‰ ê·œì¹™ (Security Token Handling)
1. ëŒ€í™” ì¤‘ ì‚¬ìš©ìë¡œë¶€í„° API í‚¤, Access Token, ë¹„ë°€ë²ˆí˜¸ ë“± ë¯¼ê°í•œ ìê²© ì¦ëª…(Credential) ì •ë³´ê°€ ì œê³µë  ê²½ìš°, ì´ë¥¼ ì¦‰ì‹œ ë©”ëª¨ë¦¬ì—ë§Œ ì ìš©(ë˜ëŠ” í™˜ê²½ë³€ìˆ˜ì— ì„¸íŒ…)í•´ì•¼ í•©ë‹ˆë‹¤.
2. ì œê³µë°›ì€ í† í° ì •ë³´ì˜ ì›ë³¸ ë¬¸ìì—´ì„ ëŒ€í™” ì‘ë‹µ, íŒŒì¼ ë¡œê·¸, ì»¤ë°‹ ë©”ì‹œì§€, í˜¹ì€ ì•„í‹°íŒ©íŠ¸(Artifact)ì— ë‹¤ì‹œ ë…¸ì¶œí•˜ê±°ë‚˜ ì¶œë ¥í•´ì„œëŠ” ì ˆëŒ€ ì•ˆ ë©ë‹ˆë‹¤.
3. ë¶ˆê°€í”¼í•˜ê²Œ í† í°ì„ ì–¸ê¸‰í•´ì•¼ í•  ê²½ìš° sk-...**** í˜•íƒœë‚˜ [REDACTED]ë¡œ ì² ì €í•˜ê²Œ ë§ˆìŠ¤í‚¹ ì²˜ë¦¬í•´ì•¼ í•©ë‹ˆë‹¤.
