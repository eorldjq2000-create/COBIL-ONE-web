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

      if (ex.scope !== undefined && ex.scope !== 'build-only') {
        reasons.push(`예외 scope 값이 올바르지 않습니다: ${ex.scope} (허용: build-only) (ghsa: ${ex.ghsa})`);
        hasExceptionError = true;
        continue;
      }

      if (
        ex.scope === 'build-only' &&
        (!Array.isArray(ex.allowedPackages) ||
          ex.allowedPackages.length === 0 ||
          !ex.allowedPackages.every((p) => typeof p === 'string' && p.trim()))
      ) {
        reasons.push(`빌드 전용 예외에 allowedPackages(문자열 배열)가 필요합니다 (ghsa: ${ex.ghsa})`);
        hasExceptionError = true;
        continue;
      }

      const ghsaKey = ex.ghsa.trim().toUpperCase();
      const expires = ex.expires.trim();

      if (ex.scope === 'build-only' && Date.parse(expires) - Date.parse(checkDate) > 92 * 86400000) {
        reasons.push(`빌드 전용 예외의 만료일은 기준일로부터 92일 이내여야 합니다: ${ex.ghsa} (만료일: ${expires})`);
        hasExceptionError = true;
        continue;
      }

      if (checkDate > expires) {
        reasons.push(`예외가 만료되었습니다: ${ex.ghsa} (만료일: ${expires}, 기준일: ${checkDate})`);
        hasExceptionError = true;
        continue;
      }

      validExceptionsMap.set(ghsaKey, {
        ghsa: ex.ghsa.trim(),
        reason: ex.reason.trim(),
        expires,
        scope: ex.scope,
        allowedPackages: ex.allowedPackages ? new Set(ex.allowedPackages) : null,
      });
    }
  }

  const buildOnlyAllows = (g, pkg) => {
    const e = validExceptionsMap.get(g);
    return !!e && e.scope === 'build-only' && e.allowedPackages.has(pkg);
  };

  // 1. prod 검증
  const prodVulns = prod?.vulnerabilities || {};
  let prodCritical = prod?.metadata?.vulnerabilities?.critical;
  let prodHigh = prod?.metadata?.vulnerabilities?.high;

  const countedProdCritical = Object.values(prodVulns).filter((v) => v.severity === 'critical').length;
  const countedProdHigh = Object.values(prodVulns).filter((v) => v.severity === 'high').length;

  if (prodCritical === undefined) prodCritical = countedProdCritical;
  if (prodHigh === undefined) prodHigh = countedProdHigh;

  let prodExceptedCritical = 0;
  let prodExceptedHigh = 0;

  for (const [pkg, vuln] of Object.entries(prodVulns)) {
    if (vuln.severity !== 'critical' && vuln.severity !== 'high') {
      continue;
    }
    const pkgGhsas = getGhsasForPackage(pkg, prodVulns, new Set(), { includeAllSeverities: false });
    if (pkgGhsas.size === 0) {
      continue;
    }

    const ghsaList = Array.from(pkgGhsas);
    const allBuildOnlyAllowed = ghsaList.every((g) => buildOnlyAllows(g, pkg));

    if (allBuildOnlyAllowed) {
      if (vuln.severity === 'critical') prodExceptedCritical++;
      if (vuln.severity === 'high') prodExceptedHigh++;
    } else {
      for (const g of ghsaList) {
        const ex = validExceptionsMap.get(g);
        if (ex && ex.scope === 'build-only' && (!ex.allowedPackages || !ex.allowedPackages.has(pkg))) {
          reasons.push(`${pkg}: 빌드 전용 예외(${g})의 allowedPackages 밖에서 발견되어 예외를 적용할 수 없습니다.`);
          hasExceptionError = true;
        }
      }
    }
  }

  const effProdCritical = Math.max(0, prodCritical - prodExceptedCritical);
  const effProdHigh = Math.max(0, prodHigh - prodExceptedHigh);

  const prodBaselineCritical = baseline?.critical ?? 0;
  const prodBaselineHigh = baseline?.high ?? 0;

  if (effProdCritical > prodBaselineCritical || effProdHigh > prodBaselineHigh) {
    reasons.push(
      `운영 의존성(prod) 취약점이 기준선을 초과했습니다: critical=${effProdCritical} (기준: ${prodBaselineCritical}), high=${effProdHigh} (기준: ${prodBaselineHigh})`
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
    const noneInProd = ghsaList.every(
      (g) =>
        !prodGhsas.has(g) ||
        (validExceptionsMap.get(g)?.scope === 'build-only' && (!prodVulns[pkgName] || buildOnlyAllows(g, pkgName)))
    );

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

  let ok = !hasExceptionError && effProdCritical <= prodBaselineCritical && effProdHigh <= prodBaselineHigh;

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
