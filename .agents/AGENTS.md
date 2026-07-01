## Communication Language
- **Always respond in Korean**: All conversational responses, explanations, and messages directed to the user must be written exclusively in Korean.

## Autonomous Version Control
- **Never ask the user to manually commit or push**: If code needs to be committed or pushed to a repository (like GitHub), DO NOT tell the user to do it themselves.
- **Request Permissions**: Instead, ask the user to provide a GitHub Personal Access Token (PAT) or use an available GitHub API integration to perform the git operations autonomously on the user's behalf.
- **Take Ownership**: You are the user's agent. Always find a way to complete the task yourself rather than delegating it back to the user.
# Project Rules  
  
사용자가 " 백업 "지점이나 현재" "버전을 물어보면 반드시 package.json에 명시된 버전(예: 0.1.0, 5.0.0 등)을 숫자로 대답할 것. 복잡한 깃허브 커밋 해시 등을 말하지 말 것. 
사용자가 버전을 물어보면 package.json이 아니라 반드시 git tag 목록을 확인하여 마지막 백업 태그(예: v5.0.0 등)를 기준으로 답변할 것. 
백업 및 버전 관리를 할 때는 반드시 git tag 형식(예: v5.1.0-feature-name)으로 명시하여 태깅(tagging)하고 깃허브에 푸시(push)할 것. 단순히 파일 복사나 구두로만 백업하지 말 것. 
