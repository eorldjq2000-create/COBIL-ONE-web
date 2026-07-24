const fs = require('fs');

function rewritePage() {
    let content = fs.readFileSync('src/app/hr/recruiting/page.tsx', 'utf-8');

    // 1. Update imports
    content = content.replace(
        `import { useRecruitingAts, Candidate, JobTemplate } from '@/hooks/useRecruitingAts';`,
        `import { useRecruitingAts, Candidate, JobTemplate, JobPosting } from '@/hooks/useRecruitingAts';`
    );
    if (!content.includes('import { Edit2')) {
        content = content.replace(
            'from "lucide-react";',
            ', Edit2, Calendar } from "lucide-react";'
        );
    }

    // 2. Update state variables
    content = content.replace(
        'const [showJobModal, setShowJobModal] = useState(false);',
        `const [showJobModal, setShowJobModal] = useState<JobPosting | 'NEW' | null>(null);\n  const [listFilter, setListFilter] = useState<'ACTIVE' | 'CLOSED'>('ACTIVE');`
    );

    // 3. Update handleCreateJob to handleSaveJob
    const handleCreateJobOld = `  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const title = fd.get('title') as string;
    const position = fd.get('position') as string;
    const minPay = fd.get('minPay') ? Number(fd.get('minPay')) : undefined;
    const maxPay = fd.get('maxPay') ? Number(fd.get('maxPay')) : undefined;
    const templateId = fd.get('templateId') as string;
    const isComplianceChecked = fd.get('isComplianceChecked') === 'on';

    if (!isComplianceChecked) {
      alert(t('[컴플라이언스 위반] 채용절차법 준수 서약에 동의해야 합니다.'));
      return;
    }
    
    if (!templateId) {
      alert(t('공고 양식(템플릿)을 선택해주세요.'));
      return;
    }

    await createPosting({
      title,
      position,
      minPay,
      maxPay,
      templateId,
      isComplianceChecked
    });
    
    alert(t('✅ 공고가 안전하게 발행되었습니다.'));
    setShowJobModal(false);
  };`;

    const handleSaveJobNew = `  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const title = fd.get('title') as string;
    const position = fd.get('position') as string;
    const templateId = fd.get('templateId') as string;
    const isComplianceChecked = fd.get('isComplianceChecked') === 'on';
    
    const hasDeadline = fd.get('hasDeadline') !== 'on'; // if 'on' it means "무기한" is checked
    const deadlineStr = fd.get('deadline') as string;
    let deadline = null;
    if (hasDeadline && deadlineStr) {
      deadline = new Date(deadlineStr + ':00+09:00').toISOString();
    }
    
    const experienceLevel = fd.getAll('experienceLevel') as string[];
    const education = fd.get('education') as string;
    const employmentType = fd.get('employmentType') as string;
    const salaryDesc = fd.get('salaryDesc') as string;
    const location = fd.get('location') as string;

    if (!isComplianceChecked && showJobModal === 'NEW') {
      alert(t('[컴플라이언스 위반] 채용절차법 준수 서약에 동의해야 합니다.'));
      return;
    }
    
    if (showJobModal === 'NEW' && !templateId) {
      alert(t('공고 양식(템플릿)을 선택해주세요.'));
      return;
    }

    const jobData: any = {
      title,
      position,
      deadline,
      experienceLevel,
      education,
      employmentType,
      salaryDesc,
      location,
    };
    if (showJobModal === 'NEW') {
      jobData.templateId = templateId;
      jobData.isComplianceChecked = isComplianceChecked;
      await createPosting(jobData);
      toast.success(t('✅ 공고가 발행되었습니다.'));
    } else if (typeof showJobModal === 'object' && showJobModal !== null) {
      await updatePosting(showJobModal.id, jobData, showJobModal.publicToken);
      toast.success(t('✅ 공고가 수정되었습니다.'));
    }
    
    setShowJobModal(null);
  };`;

    content = content.replace(handleCreateJobOld, handleSaveJobNew);
    
    // 4. Update the "신규 채용 공고 개설" button action
    content = content.replace('setShowJobModal(true)', `setShowJobModal('NEW')`);

    // 5. Update the List UI + Accordion + Modal Form
    const startIdx = content.indexOf('{/* Multi-Board 공고 탭 */}');
    const endIdx = content.indexOf('{/* 칸반 보드 영역 */}');
    
    if (startIdx !== -1 && endIdx !== -1) {
        const newListUi = `{/* 공고 리스트 (드롭다운 & 아코디언 뷰) */}
        <div className="mb-6">
          <div className="flex gap-2 mb-4">
            <button
              onClick={() => { setListFilter('ACTIVE'); setSelectedPostingId(null); }}
              className={\`px-4 py-2 rounded-lg font-bold text-sm transition-all \${listFilter === 'ACTIVE' ? 'bg-indigo-600 text-white shadow-md' : 'bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-neutral-700'}\`}
            >
              {t('진행 중인 공고')}
            </button>
            <button
              onClick={() => { setListFilter('CLOSED'); setSelectedPostingId(null); }}
              className={\`px-4 py-2 rounded-lg font-bold text-sm transition-all \${listFilter === 'CLOSED' ? 'bg-gray-600 text-white shadow-md' : 'bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-neutral-700'}\`}
            >
              {t('마감된 공고')}
            </button>
          </div>

          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
            {postings.filter(p => listFilter === 'ACTIVE' ? p.status !== 'CLOSED' : p.status === 'CLOSED').length === 0 ? (
              <div className="p-8 text-center text-gray-500">{t('공고가 없습니다.')}</div>
            ) : postings.filter(p => listFilter === 'ACTIVE' ? p.status !== 'CLOSED' : p.status === 'CLOSED').map((post) => (
              <div key={post.id} className="border-b border-gray-100 dark:border-neutral-800 last:border-0">
                <div 
                  className={\`flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50 dark:hover:bg-neutral-800/50 transition-colors \${selectedPostingId === post.id ? 'bg-indigo-50/50 dark:bg-indigo-900/10' : ''}\`}
                  onClick={() => setSelectedPostingId(selectedPostingId === post.id ? null : post.id)}
                >
                  <div className="flex items-center gap-3">
                    <div className={\`w-2 h-2 rounded-full \${post.status === 'CLOSED' ? 'bg-gray-400' : 'bg-emerald-500'}\`} />
                    <span className="font-bold text-gray-900 dark:text-gray-100">{post.title}</span>
                    <span className="text-sm text-gray-500">{post.position}</span>
                  </div>
                  <ChevronDown className={\`w-5 h-5 text-gray-400 transition-transform \${selectedPostingId === post.id ? 'rotate-180' : ''}\`} />
                </div>
                
                {selectedPostingId === post.id && (
                  <div className="p-4 bg-gray-50 dark:bg-neutral-800/30 border-t border-gray-100 dark:border-neutral-800 space-y-4">
                    {/* 공고 요약표 */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-white dark:bg-neutral-900 p-4 rounded-xl border border-gray-100 dark:border-neutral-800">
                      <div>
                        <div className="text-xs text-gray-500 mb-1">{t('마감 기한')}</div>
                        <div className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-indigo-500" />
                          {post.deadline ? new Date(post.deadline).toLocaleString() : t('상시 채용')}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-gray-500 mb-1">{t('경력')}</div>
                        <div className="text-sm font-bold text-gray-900 dark:text-white">{post.experienceLevel?.join(', ') || t('경력무관')}</div>
                      </div>
                      <div>
                        <div className="text-xs text-gray-500 mb-1">{t('학력')}</div>
                        <div className="text-sm font-bold text-gray-900 dark:text-white">{post.education || t('학력무관')}</div>
                      </div>
                      <div>
                        <div className="text-xs text-gray-500 mb-1">{t('급여/근무형태')}</div>
                        <div className="text-sm font-bold text-gray-900 dark:text-white">{post.salaryDesc || '-'} / {post.employmentType || '-'}</div>
                      </div>
                    </div>

                    {/* URL 및 액션 */}
                    <div className="flex items-center justify-between p-4 bg-indigo-50 dark:bg-indigo-900/10 border border-indigo-200 dark:border-indigo-800/50 rounded-xl">
                      <div className="flex items-center gap-3">
                        <Link className="w-5 h-5 text-indigo-600 dark:text-indigo-400" href={\`/apply/\${post.publicToken || \`\${companyCode}/\${post.id}\`}\`} />
                        <div>
                          <h4 className="font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-2">
                            {t('외부 배포용 Public 링크')}
                            {post.status === 'CLOSED' && (
                              <span className="text-xs bg-gray-500 text-white px-2 py-0.5 rounded-full">{t('마감됨')}</span>
                            )}
                          </h4>
                          <p className="text-sm text-indigo-600 dark:text-indigo-400">cobilone.cobil.kr/apply/{post.publicToken || \`\${companyCode}/\${post.id}\`}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button 
                          onClick={() => {
                            const link = \`https://cobilone.cobil.kr/apply/\${post.publicToken || \`\${companyCode}/\${post.id}\`}\`;
                            navigator.clipboard.writeText(link);
                            toast.success(t('공고 링크가 복사되었습니다.'));
                          }} 
                          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-neutral-900 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/30 rounded-lg font-bold border border-indigo-200 dark:border-indigo-800 transition-colors"
                        >
                          <Copy className="w-4 h-4" /> {t('링크 복사')}
                        </button>
                        
                        <button
                          onClick={() => setShowJobModal(post)}
                          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-neutral-900 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg font-bold border border-gray-200 dark:border-neutral-700 transition-colors"
                        >
                          <Edit2 className="w-4 h-4" /> {t('수정')}
                        </button>
                        
                        {post.status !== 'CLOSED' && (
                          <button
                            onClick={async () => {
                              if (confirm(t('이 채용 공고를 즉시 마감하시겠습니까?'))) {
                                await closePosting(post.id, post.publicToken);
                                toast.success(t('공고가 마감되었습니다.'));
                              }
                            }}
                            className="flex items-center gap-2 px-4 py-2 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-900/20 dark:text-rose-400 dark:hover:bg-rose-900/40 rounded-lg font-bold border border-rose-200 dark:border-rose-800 transition-colors"
                          >
                            <X className="w-4 h-4" /> {t('즉시 마감')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>\n\n        `;
        content = content.substring(0, startIdx) + newListUi + content.substring(endIdx);
    }

    // 6. Update the Modal Form
    const modalStartIdx = content.indexOf('{/* 신규 공고 개설 모달 */}');
    const modalEndIdx = content.indexOf('{/* SAR 및 Explainable AI 검증 모달 */}');
    
    if (modalStartIdx !== -1 && modalEndIdx !== -1) {
        const newModal = `{/* 공고 생성/수정 모달 */}
        {showJobModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 md:p-8 max-w-2xl w-full shadow-2xl relative max-h-[90vh] overflow-y-auto">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
                {showJobModal === 'NEW' ? t('신규 공고 개설 (규제 검증)') : t('공고 상세 수정')}
              </h2>
              {showJobModal === 'NEW' && (
                <p className="text-sm text-indigo-600 dark:text-indigo-400 font-semibold mb-6 flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> {t('공정채용 및 개인정보보호법 완벽 준수 모드')}
                </p>
              )}
              
              <form onSubmit={handleSaveJob} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('공고 제목')}</label>
                    <input type="text" name="title" defaultValue={showJobModal !== 'NEW' ? showJobModal.title : ''} required className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 2026 하반기 시니어 백엔드 채용')} />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('포지션명')}</label>
                    <input type="text" name="position" defaultValue={showJobModal !== 'NEW' ? showJobModal.position : ''} required className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 백엔드 개발자')} />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-gray-100 dark:border-neutral-800 pt-4">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('마감 기한')}</label>
                    <div className="flex gap-2 items-center">
                      <input 
                        type="datetime-local" 
                        name="deadline" 
                        defaultValue={showJobModal !== 'NEW' && showJobModal.deadline ? new Date(new Date(showJobModal.deadline).getTime() + 9*60*60*1000).toISOString().slice(0,16) : ''} 
                        className="flex-1 bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-sm" 
                      />
                      <label className="flex items-center gap-1 text-sm text-gray-600 dark:text-gray-400">
                        <input type="checkbox" name="hasDeadline" defaultChecked={showJobModal !== 'NEW' && !showJobModal.deadline} className="rounded" /> {t('무기한')}
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('경력 여부')}</label>
                    <div className="flex gap-4 mt-2">
                      {['신입', '경력', '경력무관'].map(opt => (
                        <label key={opt} className="flex items-center gap-1 text-sm text-gray-600 dark:text-gray-400">
                          <input type="checkbox" name="experienceLevel" value={opt} defaultChecked={showJobModal !== 'NEW' && showJobModal.experienceLevel?.includes(opt)} className="rounded text-indigo-600" /> {t(opt)}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('학력')}</label>
                    <input type="text" name="education" defaultValue={showJobModal !== 'NEW' ? showJobModal.education : ''} className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 학력무관, 대졸 이상')} />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('근무형태')}</label>
                    <input type="text" name="employmentType" defaultValue={showJobModal !== 'NEW' ? showJobModal.employmentType : ''} className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 정규직, 계약직')} />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('급여')}</label>
                    <input type="text" name="salaryDesc" defaultValue={showJobModal !== 'NEW' ? showJobModal.salaryDesc : ''} className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 면접 후 결정, 4000만원')} />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('근무지역')}</label>
                    <input type="text" name="location" defaultValue={showJobModal !== 'NEW' ? showJobModal.location : ''} className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 서울 강남구 / 재택')} />
                  </div>
                </div>
                
                {showJobModal === 'NEW' && (
                  <>
                    <div>
                      <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('공고 양식(템플릿) 선택')}</label>
                      <div className="relative">
                        <select name="templateId" required className="w-full bg-white dark:bg-neutral-950 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2 appearance-none font-medium">
                          <option value="">{t('적용할 양식을 선택하세요')}</option>
                          {templates.map(t => (
                            <option key={t.id} value={t.id}>{t.name} (질문 {t.questions.length}개)</option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 absolute right-3 top-3 text-gray-400 pointer-events-none" />
                      </div>
                      {templates.length === 0 && (
                        <p className="text-xs text-rose-500 mt-1">{t('* 먼저 공고 양식을 추가해야 합니다.')}</p>
                      )}
                    </div>
                    
                    <div className="p-4 bg-gray-50 dark:bg-neutral-800/50 border border-gray-200 dark:border-neutral-700 rounded-xl mt-4">
                      <label className="block text-sm font-bold text-gray-900 dark:text-gray-100 mb-3 flex items-center gap-2">
                        <AlertOctagon className="w-4 h-4 text-rose-500" /> {t('[필수] 채용절차법 및 개인정보보호 서약')}</label>
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input type="checkbox" name="isComplianceChecked" className="mt-1 w-4 h-4 text-indigo-600 rounded border-gray-300" />
                        <span className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                          {t('본인은 직무와 무관한 개인정보(용모·키·체중, 출신지역, 혼인여부, 재산, 직계존비속 학력·재산 등) 및 이전 직장의 연봉 정보를 수집하지 않을 것이며, 불합격자의 정보를 지체 없이 5일 이내 파기하는 본 시스템의 자동 파쇄 기능에 동의합니다.')}
                        </span>
                      </label>
                    </div>
                  </>
                )}

                <div className="flex justify-end gap-3 mt-6 pt-6 border-t border-gray-100 dark:border-neutral-800">
                  <button type="button" onClick={() => setShowJobModal(null)} className="px-5 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl font-bold transition-colors">{t('취소')}</button>
                  <button type="submit" disabled={showJobModal === 'NEW' && templates.length === 0} className="px-5 py-2 bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 rounded-xl font-bold shadow-md transition-colors">
                    {showJobModal === 'NEW' ? t('검증 후 발행') : t('변경사항 저장')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}\n\n        `;
        content = content.substring(0, modalStartIdx) + newModal + content.substring(modalEndIdx);
    }

    fs.writeFileSync('src/app/hr/recruiting/page.tsx', content, 'utf-8');
}

rewritePage();
