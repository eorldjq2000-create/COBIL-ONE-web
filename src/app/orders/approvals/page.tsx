"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
export default function OrdersApprovalsRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace("/sales?tab=order-approvals"); }, []);
  return <div className="p-8 text-center text-gray-400">페이지를 이동하는 중입니다...</div>;
}
