import { useEffect, useState } from 'react'

export function useDashboardGreeting(isCEO: boolean, t: (key: string) => string) {
  const [greetingMessage, setGreetingMessage] = useState('')
  useEffect(() => {
    if (!isCEO) return
    const messages = new Date().getHours() >= 5 && new Date().getHours() < 16
      ? [t('대표님, 오늘 하루도 화이팅입니다~!! 🌟'), t('좋은 아침입니다! 오늘 하루도 순조롭게 풀리길 바랍니다. 🚀'), t('활기찬 하루의 시작, 오늘도 멋진 성과 기대하겠습니다! 💪'), t('새로운 아침입니다. 오늘도 긍정적인 에너지로 가득 채워보세요! ✨'), t('대표님의 리더십으로 오늘도 성공적인 하루가 될 것입니다! 👏')]
      : [t('오늘도 고생하셨습니다~!!! 푹 쉬시고 내일 뵙겠습니다. 🌙'), t('수고 많으셨습니다. 편안한 저녁 시간 보내세요. 🍷'), t('오늘 하루도 수많은 결정 내리시느라 고생하셨습니다! 👍'), t('대표님의 노고에 감사드립니다. 평안한 밤 되세요. 🌌'), t('바쁜 하루 마무리 잘 하시고, 재충전의 시간 가지시길 바랍니다. 💤')]
    setGreetingMessage(messages[Math.floor(Math.random() * messages.length)])
  }, [isCEO, t])
  return greetingMessage
}
