"use client";

import { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { doc, updateDoc, getDoc, collection, query, where, getDocs, setDoc, deleteDoc } from "firebase/firestore";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Package } from "lucide-react";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [showSignupOptions, setShowSignupOptions] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    sessionStorage.setItem("isLoggingIn", "true");
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      
      try {
        const sessionId = Math.random().toString(36).substring(2) + Date.now().toString(36);
        localStorage.setItem("sessionId", sessionId);
        await setDoc(doc(db, "Users", userCredential.user.uid), {
          sessionId: sessionId,
          email: email
        }, { merge: true });

        // Check Admins collection first
        const adminDoc = await getDoc(doc(db, "Admins", userCredential.user.uid));
        
        // Auto-migration for super admin if they log in
        if (email === 'eorldjq2000@gmail.com' && !adminDoc.exists()) {
           try {
             await setDoc(doc(db, "Admins", userCredential.user.uid), { email: 'eorldjq2000@gmail.com', created_at: new Date() }, { merge: true });
             toast.success("최상위 관리자 계정이 안전하게 업그레이드 되었습니다.");
             sessionStorage.removeItem("isLoggingIn");
             router.push("/admin-x9q2m4z8v7p1b5c0w3n");
             return;
           } catch(e) {}
        }
        
        if (adminDoc.exists()) {
          toast.success("관리자 로그인 성공!");
          sessionStorage.removeItem("isLoggingIn");
          router.push("/admin-x9q2m4z8v7p1b5c0w3n");
          return;
        }

        let userDoc = await getDoc(doc(db, "Users", userCredential.user.uid));
        let userData = userDoc.data();
        
        // --- BULLETPROOF ACCOUNT RECOVERY LOGIC ---
        // Always check if there is a better orphaned document for this email
        const q = query(collection(db, "Users"), where("email", "==", email));
        const querySnapshot = await getDocs(q);
        
        let bestDoc = null;
        let highestLevel = -1;
        
        for (const d of querySnapshot.docs) {
           const data = d.data();
           let level = data.permission_level || 0;
           if (data.role === 'admin') level = 999;
           else if (data.role === 'master' || data.role === 'personal') level = Math.max(level, 99);
           
           // If levels are equal, prefer the one with a role, or if both have roles, prefer the one that is NOT the newly created shell doc
           if (level > highestLevel || (level === highestLevel && d.id !== userCredential.user.uid)) {
              highestLevel = level;
              bestDoc = d;
           }
        }
        
        // If the best document we found is NOT the current user's UID, it means they have an older, better orphaned account!
        // We MUST migrate it to their current UID!
        if (bestDoc && bestDoc.id !== userCredential.user.uid) {
           const oldData = bestDoc.data();
           
           // Migrate to new UID
           await setDoc(doc(db, "Users", userCredential.user.uid), {
             ...oldData,
             uid: userCredential.user.uid,
             sessionId: sessionId,
             migrated_from_uid: bestDoc.id
           });
           
           // If they are a master or admin, update the Companies document to point to the new UID
           if (oldData.role === 'master' || oldData.role === 'personal' || oldData.role === 'admin') {
             if (oldData.company_code) {
               await updateDoc(doc(db, "Companies", oldData.company_code), {
                 master_uid: userCredential.user.uid
               }).catch(console.error);
             }
           }
           
           // Delete the old document to prevent duplicates
           await deleteDoc(bestDoc.ref).catch(console.error);
           
           toast.success("기존 계정 권한이 성공적으로 복구되었습니다!");
           userDoc = await getDoc(doc(db, "Users", userCredential.user.uid));
        }
        // ------------------------------
        
        userData = userDoc.data();

        if (userData?.role === 'admin') {
          toast.success("관리자 계정 확인 중...");
          router.push("/admin-x9q2m4z8v7p1b5c0w3n");
        } else {
          toast.success("계정 확인 중...");
          router.push("/");
        }
      } catch (dbError) {
        console.error("Database operation failed during login:", dbError);
        // If DB fails, they are still authenticated. We can redirect to home or show a specific error.
        toast.success("로그인 성공 (일부 정보 불러오기 실패)");
        router.push("/");
      }
    } catch (error: any) {
      console.error("Login auth error:", error);
      if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        toast.error("로그인 실패: 이메일이나 비밀번호를 확인해주세요.");
      } else if (error.code === 'auth/too-many-requests') {
        toast.error("너무 많은 로그인 시도가 있었습니다. 잠시 후 다시 시도해주세요.");
      } else {
        toast.error("로그인 처리 중 오류가 발생했습니다: " + (error.message || "알 수 없는 오류"));
      }
    } finally {
      sessionStorage.removeItem("isLoggingIn");
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-neutral-50 dark:bg-black">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl p-8 shadow-xl border border-neutral-200 dark:border-neutral-800">
        <div className="flex flex-col items-center mb-8">
          <div className="p-3 bg-blue-50 dark:bg-blue-900/30 rounded-2xl mb-4">
            <Package className="w-8 h-8 text-blue-600 dark:text-blue-500" />
          </div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">로그인</h1>
          <p className="text-neutral-500 text-sm mt-2 text-center">
            통합 재고 관리 시스템에 오신 것을 환영합니다.
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              이메일
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder="name@company.com"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              비밀번호
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors disabled:opacity-50"
          >
            {loading ? "로그인 중..." : "로그인"}
          </button>
        </form>

        <div className="mt-4 text-center">
          <Link href="/forgot-password" className="text-sm text-neutral-500 hover:text-blue-600 dark:hover:text-blue-400 font-medium transition-colors">
            비밀번호를 잊으셨나요?
          </Link>
        </div>

        <div className="mt-8 pt-6 border-t border-neutral-100 dark:border-neutral-800 flex flex-col gap-3">
          {!showSignupOptions ? (
            <button
              onClick={() => setShowSignupOptions(true)}
              className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl shadow-md hover:shadow-lg transition-all text-center"
            >
              회원가입
            </button>
          ) : (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-300 flex flex-col gap-3">
              <Link 
                href="/register" 
                className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl shadow-md hover:shadow-lg transition-all text-center"
              >
                새로운 회사 등록 (대표자 가입)
              </Link>
              <Link 
                href="/register-staff" 
                className="w-full py-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-medium rounded-xl transition-colors text-center"
              >
                초대 코드로 가입 (직원용)
              </Link>
              <Link 
                href="/register-personal" 
                className="w-full py-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-900/50 hover:bg-green-100 dark:hover:bg-green-900/40 text-green-700 dark:text-green-400 font-medium rounded-xl transition-colors text-center"
              >
                혼자 사용하기 (개인용 가입)
              </Link>
              <button 
                onClick={() => setShowSignupOptions(false)}
                className="mt-2 text-sm text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 transition-colors"
              >
                취소
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
