"use client";
import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { auth } from '@/lib/firebase';
import { AccountModel } from '@/lib/defaultAccounts';
import { AlertCircle, CheckCircle2, ScanText, UploadCloud, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from "@/contexts/LanguageContext";
import { useOcrProcessor } from '@/hooks/useOcrProcessor';

interface JournalEntryFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

interface ClientModel {
  id: string;
  client_name: string;
}

interface ProjectModel {
  id: string;
  project_name: string;
}

export default function JournalEntryForm({ onSuccess, onCancel }: JournalEntryFormProps) {
          <button type="submit" disabled={isLoading} className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2">
            {isLoading ? '저장 중...' : '전표 발행하기'}
          </button>
        </div>
      </form>
    </div>
  );
}
