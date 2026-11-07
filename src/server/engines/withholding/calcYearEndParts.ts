// Origin: src/lib/hr/yearEnd/computeSettlement.parts.ts:1-57
const B0 = BigInt(0);
const B8 = BigInt(8);
const B10 = BigInt(10);
const B100 = BigInt(100);
const B1000 = BigInt(1000);

export function truncate10(amount: bigint): bigint {
  if (amount <= B0) return B0;
  return (amount / B10) * B10;
}

export function calcEarnedIncomeDeduction(salary: bigint): bigint {
  if (salary <= B0) return B0;
  let deduction = B0;
  if (salary <= BigInt(5000000)) {
    deduction = (salary * BigInt(70)) / B100;
  } else if (salary <= BigInt(15000000)) {
    deduction = BigInt(3500000) + ((salary - BigInt(5000000)) * BigInt(40)) / B100;
  } else if (salary <= BigInt(45000000)) {
    deduction = BigInt(7500000) + ((salary - BigInt(15000000)) * BigInt(15)) / B100;
  } else if (salary <= BigInt(100000000)) {
    deduction = BigInt(12000000) + ((salary - BigInt(45000000)) * BigInt(5)) / B100;
  } else {
    deduction = BigInt(14750000) + ((salary - BigInt(100000000)) * BigInt(2)) / B100;
  }
  if (deduction > BigInt(20000000)) deduction = BigInt(20000000);
  return deduction > salary ? salary : deduction;
}

export function calcTaxFromBase(base: bigint): bigint {
  if (base <= B0) return B0;
  let tax = B0;
  if (base <= BigInt(14000000)) {
    tax = (base * BigInt(6)) / B100;
  } else if (base <= BigInt(50000000)) {
    tax = (base * BigInt(15)) / B100 - BigInt(1260000);
  } else if (base <= BigInt(88000000)) {
    tax = (base * BigInt(24)) / B100 - BigInt(5760000);
  } else if (base <= BigInt(150000000)) {
    tax = (base * BigInt(35)) / B100 - BigInt(15440000);
  } else if (base <= BigInt(300000000)) {
    tax = (base * BigInt(38)) / B100 - BigInt(19940000);
  } else if (base <= BigInt(500000000)) {
    tax = (base * BigInt(40)) / B100 - BigInt(25940000);
  } else if (base <= BigInt(1000000000)) {
    tax = (base * BigInt(42)) / B100 - BigInt(35940000);
  } else {
    tax = (base * BigInt(45)) / B100 - BigInt(65940000);
  }
  return truncate10(tax);
}

export function calcEarnedIncomeCredit(calculatedTax: bigint, salary: bigint): bigint {
  if (calculatedTax <= B0) return B0;
  let credit = B0;
  if (calculatedTax <= BigInt(1300000)) {
    credit = (calculatedTax * BigInt(55)) / B100;
  } else {
    credit = BigInt(715000) + ((calculatedTax - BigInt(1300000)) * BigInt(30)) / B100;
  }
  let limit = BigInt(740000);
  if (salary <= BigInt(33000000)) {
    limit = BigInt(740000);
  } else if (salary <= BigInt(70000000)) {
    const excess = salary - BigInt(33000000);
    const comp = BigInt(740000) - (excess * B8) / B1000;
    limit = comp < BigInt(660000) ? BigInt(660000) : comp;
  } else if (salary <= BigInt(120000000)) {
    const excess = salary - BigInt(70000000);
    const comp = BigInt(660000) - (excess * BigInt(50)) / B100;
    limit = comp < BigInt(500000) ? BigInt(500000) : comp;
  } else {
    const excess = salary - BigInt(120000000);
    const comp = BigInt(500000) - (excess * BigInt(50)) / B100;
    limit = comp < BigInt(200000) ? BigInt(200000) : comp;
  }
  return truncate10(credit > limit ? limit : credit);
}
