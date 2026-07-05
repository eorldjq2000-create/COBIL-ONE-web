import { NextResponse } from "next/server"
import { GoogleGenerativeAI } from "@google/generative-ai"

export const maxDuration = 60 // Prevent Vercel 504 Timeout for LLM tasks

export async function POST(req: Request) {
  try {
    const { contents } = await req.json()
    
    if (!contents || !Array.isArray(contents)) {
      return NextResponse.json({ error: "Missing or invalid contents parameter" }, { status: 400 })
    }

    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) {
      return NextResponse.json({ error: "Gemini API Key is not configured." }, { status: 500 })
    }

    const genAI = new GoogleGenerativeAI(apiKey)
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-latest" }) 
    
    const result = await model.generateContent(contents)
    const summary = result.response.text()

    return NextResponse.json({ success: true, summary })
  } catch (error: any) {
    console.error("Summarization error:", error)
    return NextResponse.json({ error: error.message || "Failed to summarize" }, { status: 500 })
  }
}
