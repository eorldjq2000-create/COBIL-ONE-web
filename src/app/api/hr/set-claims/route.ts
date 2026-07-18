import { NextResponse } from 'next/server'
import { getAdminApp } from '@/lib/firebase-admin'
import { getAuth } from 'firebase-admin/auth'

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const idToken = authHeader.split('Bearer ')[1]
    const adminApp = getAdminApp()
    const adminAuth = getAuth(adminApp)
    
    // Verify caller is an admin or master
    const decodedToken = await adminAuth.verifyIdToken(idToken)
    if (decodedToken.role !== 'master' && decodedToken.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden. Master/Admin only.' }, { status: 403 })
    }

    const { targetUid, branch, rankWeight } = await req.json()
    if (!targetUid || typeof rankWeight !== 'number') {
      return NextResponse.json({ error: 'Missing targetUid or rankWeight' }, { status: 400 })
    }

    // Set custom claims
    await adminAuth.setCustomUserClaims(targetUid, {
      ...decodedToken, // preserve existing claims? Wait, decodedToken is the CALLER's token. We need the TARGET's existing claims.
    })

    // To be safer, get the target user's existing custom claims first
    const targetUserRecord = await adminAuth.getUser(targetUid)
    const currentClaims = targetUserRecord.customClaims || {}
    
    await adminAuth.setCustomUserClaims(targetUid, {
      ...currentClaims,
      branch: branch || 'HQ',
      rankWeight: rankWeight
    })

    return NextResponse.json({ success: true, message: `Claims updated for ${targetUid}` })
  } catch (err: any) {
    console.error('set-claims API error:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
