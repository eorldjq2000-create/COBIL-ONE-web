import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebase-admin"
import { GoogleGenerativeAI } from "@google/generative-ai"

export const maxDuration = 60 // Prevent Vercel 504 Timeout for LLM tasks

export async function POST(req: Request) {
  try {
    const { companyCode, meetingId } = await req.json()
    if (!companyCode || !meetingId) {
      return NextResponse.json({ error: "Missing parameters" }, { status: 400 })
    }

    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) {
      return NextResponse.json({ error: "Gemini API Key is not configured." }, { status: 500 })
    }

    const genAI = new GoogleGenerativeAI(apiKey)

    // 1. Fetch meeting
    const meetingRef = adminDb.collection("Companies").doc(companyCode).collection("Meetings").doc(meetingId)
    const meetingSnap = await meetingRef.get()
    
    if (!meetingSnap.exists) {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 })
    }

    // 2. Fetch messages
    const messagesSnap = await meetingRef.collection("Messages").orderBy("created_at", "asc").get()
    
    if (messagesSnap.empty) {
      return NextResponse.json({ error: "No messages to summarize" }, { status: 400 })
    }

    // 3. Prepare Prompt & Images
    let promptText = "다음은 우리 회사의 실시간 회의(채팅) 기록입니다. 이 내용을 바탕으로 전문적이고 깔끔한 회의록을 작성해주세요.\n\n"
    promptText += "--- 회의 기록 ---\n"
    
    const contents: any[] = []
    const textParts: string[] = []

    messagesSnap.docs.forEach(doc => {
      const data = doc.data()
      if (data.image_url && typeof data.image_url === 'string') {
        textParts.push(`[${data.sender_name}님이 회의 자료(이미지)를 업로드했습니다]`)
        // Convert base64 to Generative Part
        try {
          const match = data.image_url.match(/^data:(image\/[a-zA-Z]+);base64,(.+)$/)
          if (match) {
            const mimeType = match[1]
            const base64Data = match[2]
            contents.push({
              inlineData: {
                data: base64Data,
                mimeType: mimeType
              }
            })
          }
        } catch (e) {
          console.error("Image parse error", e)
        }
      } else {
        textParts.push(`${data.sender_name}: ${data.text}`)
      }
    })

    promptText += textParts.join("\n")
    promptText += "\n------------------\n\n"
    promptText += "요청사항:\n"
    promptText += "1. 핵심 안건 및 회의 주제 요약\n"
    promptText += "2. 주요 논의 및 결정 사항\n"
    promptText += "3. 향후 계획 (담당자가 있다면 반드시 명시)\n"
    promptText += "4. 만약 첨부된 회의 자료(이미지)가 있다면, 그 속의 내용(그래프, 화이트보드, 문서 텍스트 등)을 시각적으로 읽어내어 요약에 반드시 반영할 것.\n"
    promptText += "5. 불필요한 인사말이나 잡담은 제외하고 마크다운 형식으로 보기 좋게 정리해줘."

    // Put text prompt as the first element in contents array
    contents.unshift({ text: promptText })

    // 4. Call Gemini Multi-Modal
    // Using gemini-1.5-flash which is extremely fast and natively supports multi-modal vision
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" }) 
    const result = await model.generateContent(contents)
    const summary = result.response.text()

    // 5. Update Meeting Status and Summary
    await meetingRef.update({
      status: "completed",
      summary: summary,
      ended_at: new Date()
    })

    return NextResponse.json({ success: true, summary })
  } catch (error: any) {
    console.error("Summarization error:", error)
    return NextResponse.json({ error: error.message || "Failed to summarize" }, { status: 500 })
  }
}
