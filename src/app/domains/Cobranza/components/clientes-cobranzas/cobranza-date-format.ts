import { Injectable } from '@angular/core';
import { NgbDateAdapter, NgbDateParserFormatter, NgbDateStruct } from '@ng-bootstrap/ng-bootstrap';

function validDate(year: number, month: number, day: number): NgbDateStruct | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day
    ? { year, month, day } : null;
}

@Injectable()
export class CobranzaIsoDateAdapter extends NgbDateAdapter<string> {
  fromModel(value: string | null): NgbDateStruct | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    return match ? validDate(Number(match[1]), Number(match[2]), Number(match[3])) : null;
  }

  toModel(date: NgbDateStruct | null): string | null {
    return date ? `${date.year.toString().padStart(4, '0')}-${date.month.toString().padStart(2, '0')}-${date.day.toString().padStart(2, '0')}` : null;
  }
}

@Injectable()
export class CobranzaDayFirstDateFormatter extends NgbDateParserFormatter {
  parse(value: string): NgbDateStruct | null {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((value || '').trim());
    return match ? validDate(Number(match[3]), Number(match[2]), Number(match[1])) : null;
  }

  format(date: NgbDateStruct | null): string {
    return date ? `${date.day.toString().padStart(2, '0')}/${date.month.toString().padStart(2, '0')}/${date.year.toString().padStart(4, '0')}` : '';
  }
}
