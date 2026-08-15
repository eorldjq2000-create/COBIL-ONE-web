import { useState, useCallback } from "react";
import { db } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { toast } from "sonner";
import { Meeting } from "./types";

interface UseMeetingMessagesProps {
  meetingId: string;
  meeting: Meeting | null;
  company_code?: string;
  userUid?: string;
  userName?: string;
}

export function useMeetingMessages({
  meetingId,
  meeting,
  company_code,
  userUid,
  userName
}: UseMeetingMessagesProps) {
  const [isSending, setIsSending] = useState(false);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || !company_code || meeting?.status === 'completed') return false;

    setIsSending(true);
    try {
      await addDoc(collection(db, "Companies", company_code, "Meetings", meetingId, "Messages"), {
        text: text.trim(),
        sender_id: userUid,
        sender_name: userName,
        created_at: serverTimestamp()
      });
      return true;
    } catch (error) {
      console.error(error);
      toast.error("메시지 전송 실패");
      return false;
    } finally {
      setIsSending(false);
    }
  }, [company_code, userUid, userName, meeting?.status, meetingId]);

  const uploadImage = useCallback(async (file: File) => {
    if (!file || !company_code || meeting?.status === 'completed') return false;

    if (!file.type.startsWith("image/")) {
      toast.error("이미지 파일만 업로드 가능합니다.");
      return false;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("5MB 이하의 이미지만 업로드 가능합니다.");
      return false;
    }

    return new Promise<boolean>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64String = reader.result as string;
        try {
          await addDoc(collection(db, "Companies", company_code, "Meetings", meetingId, "Messages"), {
            text: "[이미지 업로드됨]",
            image_url: base64String,
            sender_id: userUid,
            sender_name: userName,
            created_at: serverTimestamp()
          });
          resolve(true);
        } catch (error) {
          console.error("Image upload error", error);
          toast.error("이미지 업로드 실패 (용량이 너무 클 수 있습니다.)");
          resolve(false);
        }
      };
      reader.readAsDataURL(file);
    });
  }, [company_code, userUid, userName, meeting?.status, meetingId]);

  return {
    isSending,
    sendMessage,
    uploadImage
  };
}
