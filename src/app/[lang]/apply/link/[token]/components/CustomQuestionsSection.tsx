'use client';

import React from 'react';

export interface Question {
  id: string;
  type: 'text' | 'longtext' | 'multiple_choice';
  question: string;
  isRequired: boolean;
}

interface CustomQuestionsSectionProps {
  questions: Question[];
}

export function CustomQuestionsSection({ questions }: CustomQuestionsSectionProps) {
  if (!questions || questions.length === 0) return null;

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">추가 질문</h3>
      {questions.map((q) => (
        <div key={q.id}>
          <label htmlFor="customquestionssection-textarea-101" className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">
            {q.question} {q.isRequired && '*'}
          </label>
          {q.type === 'longtext' ? (
            <textarea id="customquestionssection-textarea-101" 
              name={`custom_${q.id}`} 
              required={q.isRequired} 
              rows={4}
              className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2"
            />
          ) : (
            <input 
              type="text" 
              name={`custom_${q.id}`} 
              required={q.isRequired}
              className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" 
            />
          )}
        </div>
      ))}
      <hr className="border-gray-200 dark:border-neutral-700 mt-6" />
    </div>
  );
}
