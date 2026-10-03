/**
 * auditPolicy.mjs
 * Evaluates npm audit results against baseline and policy exceptions.
 */

function getGhsasForPackage(pkgName, vulnerabilities, visited = new Set(), options = {}) {
  if (visited.has(pkgName)) return new Set();
  visited.add(pkgName);

  const vuln = vulnerabilities?.[pkgName];
  if (!vuln) return new Set();

  const ghsas = new Set();
  const via = Array.isArray(vuln.via) ? vuln.via : [];

  for (const item of via) {
    if (typeof item === 'string') {
      const match = item.match(/GHSA-[a-zA-Z0-9-]+/i);
      if (match) {
        ghsas.add(match[0].toUpperCase());
      } else if (vulnerabilities[item]) {
        const depVuln = vulnerabilities[item];
        if (
          options.includeAllSeverities ||
          depVuln.severity === 'critical' ||
          depVuln.severity === 'high' ||
          !depVuln.severity
        ) {
          const childGhsas = getGhsasForPackage(item, vulnerabilities, visited, options);
          for (const g of childGhsas) ghsas.add(g);
        }
      }
    } else if (item && typeof item === 'object') {
      if (!options.includeAllSeverities && item.severity && item.severity !== 'critical' && item.severity !== 'high') {
        continue;
      }
      if (item.ghsa) {
        ghsas.add(item.ghsa.toUpperCase());
      }
      if (item.url) {
        const match = item.url.match(/GHSA-[a-zA-Z0-9-]+/i);
        if (match) ghsas.add(match[0].toUpperCase());
      }
      if (item.title) {
        const match = item.title.match(/GHSA-[a-zA-Z0-9-]+/i);
        if (match) ghsas.add(match[0].toUpperCase());
      }
    }
  }

  if (vuln.ghsa) {
    ghsas.add(vuln.ghsa.toUpperCase());
  }
  if (vuln.url) {
    const match = vuln.url.match(/GHSA-[a-zA-Z0-9-]+/i);
    if (match) ghsas.add(match[0].toUpperCase());
  }

  return ghsas;
}

export function evaluateAudit({ full, prod, exceptions = [], today, baseline = { critical: 0, high: 0 } }) {
  const checkDate = today || new Date().toISOString().slice(0, 10);
  const reasons = [];
  let hasExceptionError = false;

  const validExceptionsMap = new Map();

  if (!Array.isArray(exceptions)) {
    reasons.push('예외 목록(exceptions)이 배열 형식이 아닙니다.');
    hasExceptionError = true;
  } else {
    for (const ex of exceptions) {
      if (!ex || typeof ex !== 'object') {
        reasons.push('예외 항목이 올바른 객체 형태가 아닙니다.');
        hasExceptionError = true;
        continue;
      }
      const missingFields = [];
      if (!ex.ghsa || typeof ex.ghsa !== 'string' || !ex.ghsa.trim()) missingFields.push('ghsa');
      if (!ex.reason || typeof ex.reason !== 'string' || !ex.reason.trim()) missingFields.push('reason');
      if (!ex.expires || typeof ex.expires !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ex.expires.trim())) {
        missingFields.push('expires(YYYY-MM-DD)');
      }

      if (missingFields.length > 0) {
        reasons.push(`예외 항목 필수 필드 누락: [${missingFields.join(', ')}] (ghsa: ${ex.ghsa || 'unknown'})`);
        hasExceptionError = true;
        continue;
      }

      const ghsaKey = ex.ghsa.trim().toUpperCase();
      const expires = ex.expires.trim();

      if (checkDate > expires) {
        reasons.push(`예외가 만료되었습니다: ${ex.ghsa} (만료일: ${expires}, 기준일: ${checkDate})`);
        hasExceptionError = true;
        continue;
      }

      validExceptionsMap.set(ghsaKey, {
        ghsa: ex.ghsa.trim(),
        reason: ex.reason.trim(),
        expires,
      });
    }
  }

  // 1. prod 검증
  const prodVulns = prod?.vulnerabilities || {};
  let prodCritical = prod?.metadata?.vulnerabilities?.critical;
  let prodHigh = prod?.metadata?.vulnerabilities?.high;

  const countedProdCritical = Object.values(prodVulns).filter((v) => v.severity === 'critical').length;
  const countedProdHigh = Object.values(prodVulns).filter((v) => v.severity === 'high').length;

  if (prodCritical === undefined) prodCritical = countedProdCritical;
  if (prodHigh === undefined) prodHigh = countedProdHigh;

  const prodBaselineCritical = baseline?.critical ?? 0;
  const prodBaselineHigh = baseline?.high ?? 0;

  if (prodCritical > prodBaselineCritical || prodHigh > prodBaselineHigh) {
    reasons.push(
      `운영 의존성(prod) 취약점이 기준선을 초과했습니다: critical=${prodCritical} (기준: ${prodBaselineCritical}), high=${prodHigh} (기준: ${prodBaselineHigh})`
    );
  }

  // prod에 존재하는 모든 GHSA 수집
  const prodGhsas = new Set();
  for (const pkgName of Object.keys(prodVulns)) {
    const ghsas = getGhsasForPackage(pkgName, prodVulns, new Set(), { includeAllSeverities: true });
    for (const g of ghsas) {
      prodGhsas.add(g);
    }
  }

  // 2. full 검증 및 예외 적용
  const fullVulns = full?.vulnerabilities || {};
  const excepted = [];
  let exceptedCriticalCount = 0;
  let exceptedHighCount = 0;

  for (const [pkgName, vuln] of Object.entries(fullVulns)) {
    if (vuln.severity !== 'critical' && vuln.severity !== 'high') {
      continue;
    }

    const pkgGhsas = getGhsasForPackage(pkgName, fullVulns, new Set(), { includeAllSeverities: false });

    if (pkgGhsas.size === 0) {
      continue;
    }

    const ghsaList = Array.from(pkgGhsas);
    const allInExceptions = ghsaList.every((g) => validExceptionsMap.has(g));
    const noneInProd = ghsaList.every((g) => !prodGhsas.has(g));

    if (allInExceptions && noneInProd) {
      if (vuln.severity === 'critical') exceptedCriticalCount++;
      if (vuln.severity === 'high') exceptedHighCount++;

      for (const g of ghsaList) {
        const canonical = validExceptionsMap.get(g)?.ghsa || g;
        excepted.push({ pkg: pkgName, ghsa: canonical });
      }
    } else {
      if (!allInExceptions) {
        const unapproved = ghsaList.filter((g) => !validExceptionsMap.has(g));
        reasons.push(`${pkgName}: 허용되지 않은 취약점(${unapproved.join(', ')})이 포함되어 예외를 적용할 수 없습니다.`);
      }
      if (!noneInProd) {
        const inProd = ghsaList.filter((g) => prodGhsas.has(g));
        reasons.push(`${pkgName}: 취약점(${inProd.join(', ')})이 운영 의존성(prod)에도 존재하여 예외를 적용할 수 없습니다.`);
      }
    }
  }

  // 3. 남은 취약점 카운트 계산
  let fullCritical = full?.metadata?.vulnerabilities?.critical;
  let fullHigh = full?.metadata?.vulnerabilities?.high;
  let fullModerate = full?.metadata?.vulnerabilities?.moderate;
  let fullLow = full?.metadata?.vulnerabilities?.low;

  const countedFullCritical = Object.values(fullVulns).filter((v) => v.severity === 'critical').length;
  const countedFullHigh = Object.values(fullVulns).filter((v) => v.severity === 'high').length;
  const countedFullModerate = Object.values(fullVulns).filter((v) => v.severity === 'moderate').length;
  const countedFullLow = Object.values(fullVulns).filter((v) => v.severity === 'low').length;

  if (fullCritical === undefined) fullCritical = countedFullCritical;
  if (fullHigh === undefined) fullHigh = countedFullHigh;
  if (fullModerate === undefined) fullModerate = countedFullModerate;
  if (fullLow === undefined) fullLow = countedFullLow;

  const remainingCritical = Math.max(0, fullCritical - exceptedCriticalCount);
  const remainingHigh = Math.max(0, fullHigh - exceptedHighCount);

  const counts = {
    critical: remainingCritical,
    high: remainingHigh,
    moderate: fullModerate,
    low: fullLow,
  };

  const baselineCritical = baseline?.critical ?? 0;
  const baselineHigh = baseline?.high ?? 0;

  let ok = !hasExceptionError && prodCritical <= prodBaselineCritical && prodHigh <= prodBaselineHigh;

  if (remainingCritical > baselineCritical || remainingHigh > baselineHigh) {
    ok = false;
    reasons.push(
      `critical 또는 high 취약점이 기준선을 초과했습니다: critical=${remainingCritical} (기준: ${baselineCritical}), high=${remainingHigh} (기준: ${baselineHigh})`
    );
  }

  return {
    ok,
    counts,
    excepted,
    reasons,
  };
}

export default { evaluateAudit };
