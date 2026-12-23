import { describe, it, expect } from 'vitest';
import { secureRandom } from './mathUtils';

describe('secureRandom', () => {
    it('should return a number between 0 and 1', () => {
        for (let i = 0; i < 1000; i++) {
            const val = secureRandom();
            expect(val).toBeGreaterThanOrEqual(0);
            expect(val).toBeLessThan(1);
        }
    });

    it('should return different values', () => {
        const val1 = secureRandom();
        const val2 = secureRandom();
        expect(val1).not.toBe(val2);
    });
});
