import { useState, useEffect } from "react";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs, doc, getDoc } from "firebase/firestore";
import { useAuth, RankWeight } from "@/contexts/AuthContext";

export function useCompanyLimitCheck(isAuthPage: boolean, isAdminPage: boolean) {
  const { appUser } = useAuth();
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockReason, setBlockReason] = useState("");

  useEffect(() => {
    const checkLimit = async () => {
      if (isAuthPage || isAdminPage || !appUser || !appUser.company_code || appUser.role === 'admin' || appUser.role === 'personal') {
        return;
      }
      
      try {
        const companyRef = doc(db, "Companies", appUser.company_code);
        const companySnap = await getDoc(companyRef);
        let maxStaff = 1;
        if (companySnap.exists()) {
          const companyData = companySnap.data();
          maxStaff = companyData.maxStaff || 1;
          if (companyData.planType === 'FREE') maxStaff = 1;
        }

        const usersQuery = query(collection(db, "Users"), where("company_code", "==", appUser.company_code));
        const usersSnap = await getDocs(usersQuery);
        
        if (usersSnap.size > maxStaff) {
          const allUsers = usersSnap.docs.map(doc => doc.data() as any);
          
          allUsers.sort((a, b) => {
            const rankA = a.rank ? RankWeight[a.rank as keyof typeof RankWeight] || 1 : 1;
            const rankB = b.rank ? RankWeight[b.rank as keyof typeof RankWeight] || 1 : 1;
            
            if (rankB !== rankA) {
              return rankB - rankA; // 내림차순 (직급 높은 순)
            }
            
            // 직급 같으면 가입일 기준 오름차순 (오래된 순)
            const timeA = a.joined_at?.toMillis ? a.joined_at.toMillis() : 0;
            const timeB = b.joined_at?.toMillis ? b.joined_at.toMillis() : 0;
            return timeA - timeB;
          });
          
          const allowedUsers = allUsers.slice(0, maxStaff);
          const isAllowed = allowedUsers.some(u => u.uid === appUser.uid);
          
          if (!isAllowed) {
            setIsBlocked(true);
            setBlockReason(`현재 회사의 이용 인원 한도(${maxStaff}명)를 초과하여, 직급 및 가입일 기준으로 하위 순위인 본 계정의 접속이 임시 차단되었습니다. 대표자에게 요금제 업그레이드 또는 직원 관리를 요청하세요.`);
          }
        }
      } catch (err) {
        console.error("Failed to check limit", err);
      }
    };
    
    checkLimit();
  }, [appUser, isAuthPage, isAdminPage]);

  return { isBlocked, blockReason };
}
