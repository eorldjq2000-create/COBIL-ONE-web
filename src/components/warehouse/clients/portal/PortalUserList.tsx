"use client";

import type {
  PortalUserListResult,
  PortalUserListItem,
  PortalInviteListItem,
} from './portalRequests';
import {
  classifyUserStatus,
  statusLabel,
  userActions,
  formatKstMdHm,
  inviteLabel,
} from './portalModal.logic';

interface PortalUserListProps {
  data: PortalUserListResult;
  nowMs: number;
  busy: boolean;
  t: (key: string) => string;
  onInvite: () => void;
  onReset: (uid: string) => void;
  onDisable: (user: PortalUserListItem) => void;
  onReinvite: (user: PortalUserListItem) => void;
  onResend: (id: string) => void;
  onRevoke: (id: string) => void;
}

export function PortalUserList({
  data,
  nowMs,
  busy,
  t,
  onInvite,
  onReset,
  onDisable,
  onReinvite,
  onResend,
  onRevoke,
}: PortalUserListProps) {
  const { users, invites } = data;
  const isEmpty = users.length === 0 && invites.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
          {t('포털')}
        </h3>
        <button
          type="button"
          onClick={onInvite}
          disabled={busy}
          className="px-3 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors min-h-[44px]"
        >
          {t('담당자 초대')}
        </button>
      </div>

      {isEmpty ? (
        <div className="p-8 text-center bg-neutral-50 dark:bg-neutral-800/20 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-3">
          <p className="text-sm text-neutral-500 font-medium">
            {t('아직 포털을 쓰는 담당자가 없습니다.')}
          </p>
          <button
            type="button"
            onClick={onInvite}
            disabled={busy}
            className="px-4 py-2 text-xs font-bold text-blue-600 bg-white dark:bg-neutral-900 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition-colors min-h-[44px]"
          >
            {t('담당자 초대')}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {users.map((user) => {
            const classified = classifyUserStatus(user.status);
            const actions = userActions(classified.kind);
            return (
              <div
                key={user.uid}
                className="p-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-neutral-900 dark:text-white">{user.name}</span>
                    <span className="text-xs text-neutral-500">{user.email}</span>
                    <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
                      {statusLabel(classified, t)}
                    </span>
                  </div>
                  {user.last_login_at ? (
                    <p className="text-xs text-neutral-400">
                      {t('최근 접속 {time}').replace('{time}', formatKstMdHm(user.last_login_at))}
                    </p>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {actions.resetLink && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onReset(user.uid)}
                      className="px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 rounded-lg transition-colors min-h-[44px]"
                    >
                      {t('재설정 링크')}
                    </button>
                  )}
                  {actions.disable && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onDisable(user)}
                      className="px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors min-h-[44px]"
                    >
                      {t('사용 중지')}
                    </button>
                  )}
                  {actions.reinvite && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onReinvite(user)}
                      className="px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 rounded-lg transition-colors min-h-[44px]"
                    >
                      {t('다시 초대')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {invites.length > 0 && (
        <div className="space-y-3 pt-2">
          <h4 className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
            {t('대기 중 초대')} ({invites.length})
          </h4>
          <div className="space-y-2">
            {invites.map((inv: PortalInviteListItem) => (
              <div
                key={inv.id}
                className="p-3 bg-neutral-50/50 dark:bg-neutral-800/30 border border-neutral-200 dark:border-neutral-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">{inv.name}</span>
                    <span className="text-xs text-neutral-500">{inv.email}</span>
                  </div>
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    {inviteLabel(inv, nowMs, t)}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onResend(inv.id)}
                    className="px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 rounded-lg transition-colors min-h-[44px]"
                  >
                    {t('재발송')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRevoke(inv.id)}
                    className="px-2.5 py-1.5 text-xs font-medium text-neutral-500 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg transition-colors min-h-[44px]"
                  >
                    {t('취소')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
