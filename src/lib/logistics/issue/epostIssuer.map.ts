import { classifyHttp, type IssueResult } from './classifyHttp';
import type { IssueRequest, ProviderCredentialContext } from './issuer';

export function extractXmlTag(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? match[1].trim() : null;
}

export function buildEpostIssueXml(req: IssueRequest): string {
  const contract = req.ctx.contract;
  const recipient = req.recipient;
  const parcel = req.parcel;

  return `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:epost="http://epost.go.kr/">
  <soapenv:Header/>
  <soapenv:Body>
    <epost:applyParcel>
      <reqNo>${req.vendorOrderNo}</reqNo>
      <contractCode>${contract.contract_code}</contractCode>
      <senderName>${contract.sender.name}</senderName>
      <senderPhone>${contract.sender.phone}</senderPhone>
      <senderZip>${contract.sender.zip}</senderZip>
      <senderAddr>${contract.sender.address}</senderAddr>
      <rcvName>${recipient.name}</rcvName>
      <rcvPhone>${recipient.phone}</rcvPhone>
      <rcvZip>${recipient.zip}</rcvZip>
      <rcvAddr>${recipient.address}</rcvAddr>
      <rcvAddrDetail>${recipient.address_detail || ''}</rcvAddrDetail>
      <itemName>${parcel.item_name}</itemName>
    </epost:applyParcel>
  </soapenv:Body>
</soapenv:Envelope>`;
}

export function buildEpostCancelXml(issueRef: string, ctx: ProviderCredentialContext): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:epost="http://epost.go.kr/">
  <soapenv:Header/>
  <soapenv:Body>
    <epost:cancelParcel>
      <contractCode>${ctx.contract.contract_code}</contractCode>
      <issueRef>${issueRef}</issueRef>
    </epost:cancelParcel>
  </soapenv:Body>
</soapenv:Envelope>`;
}

export function parseEpostIssueResponse(xml: string, status: number): IssueResult {
  const resCode = extractXmlTag(xml, 'resCode');
  const errMsg = extractXmlTag(xml, 'errMsg') || extractXmlTag(xml, 'message');
  const regiNo = extractXmlTag(xml, 'regiNo') || extractXmlTag(xml, 'invcNo');
  const reqNo = extractXmlTag(xml, 'reqNo');

  return classifyHttp({
    phase: 'sent',
    status,
    bodyText: xml,
    parsedTrackingNo: regiNo,
    issueRef: reqNo || regiNo || undefined,
    vendorErrorCode: resCode,
    vendorErrorMessage: errMsg,
  });
}

export function parseEpostCancelResponse(
  xml: string,
  status: number
): { ok: true } | { ok: false; code: 'ALREADY_PICKED_UP' | string; message: string } {
  if (status !== 200) {
    return { ok: false, code: `HTTP_${status}`, message: `취소 요청 실패(${status})` };
  }

  const resCode = extractXmlTag(xml, 'resCode');
  const errMsg = extractXmlTag(xml, 'errMsg') || extractXmlTag(xml, 'message') || '취소 실패';

  if (resCode === '0000') {
    return { ok: true };
  }

  if (resCode === 'CAN-002' || /집하/.test(errMsg)) {
    return { ok: false, code: 'ALREADY_PICKED_UP', message: errMsg };
  }

  return { ok: false, code: resCode || 'CANCEL_FAILED', message: errMsg };
}

export function parseEpostContractResponse(
  xml: string,
  status: number
): { approval: 'APPROVED' | 'PENDING' | 'REJECTED'; message?: string } {
  if (status === 401) {
    return { approval: 'REJECTED', message: '인증 실패(서비스키 오류)' };
  }
  const resCode = extractXmlTag(xml, 'resCode');
  const errMsg = extractXmlTag(xml, 'errMsg') || extractXmlTag(xml, 'message');
  if (status === 200 && resCode === '0000') {
    return { approval: 'APPROVED', message: '계약 승인 확인됨' };
  }
  return { approval: 'REJECTED', message: errMsg || '계약 확인 불가' };
}
