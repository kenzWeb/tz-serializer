const B91 =
	'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,-./:;<=>?@[]^_`{|}~'

function encodeBase91(bytes) {
	let result = '',
		n = 0,
		c = 0
	for (let i = 0; i < bytes.length; i++) {
		n |= bytes[i] << c
		c += 8
		if (c > 13) {
			let v = n & 8191
			if (v > 88) {
				n >>= 13
				c -= 13
			} else {
				v = n & 16383
				n >>= 14
				c -= 14
			}
			result += B91[v % 91] + B91[Math.floor(v / 91)]
		}
	}
	if (c > 0) {
		result += B91[n % 91]
		if (c > 7 || n > 90) result += B91[Math.floor(n / 91)]
	}
	return result
}

function decodeBase91(str) {
	const result = []
	let n = 0,
		c = 0,
		v = -1
	for (let i = 0; i < str.length; i++) {
		const p = B91.indexOf(str[i])
		if (p === -1) continue
		if (v < 0) {
			v = p
		} else {
			v += p * 91
			n |= v << c
			c += (v & 8191) > 88 ? 13 : 14
			while (c >= 8) {
				result.push(n & 255)
				n >>= 8
				c -= 8
			}
			v = -1
		}
	}
	if (v > -1) result.push((n | (v << c)) & 255)
	return new Uint8Array(result)
}

function encodeBitmap(numbers) {
	const bytes = new Uint8Array(39)
	bytes[0] = 0
	for (const num of numbers) {
		const idx = num - 1
		bytes[Math.floor(idx / 8) + 1] |= 1 << (idx % 8)
	}
	return encodeBase91(bytes)
}

function decodeBitmap(bytes) {
	const numbers = []
	for (let i = 0; i < 300; i++) {
		const bytePos = Math.floor(i / 8) + 1
		if (bytePos < bytes.length && bytes[bytePos] & (1 << (i % 8))) {
			numbers.push(i + 1)
		}
	}
	return numbers
}

function encodeDelta(numbers) {
	const sorted = [...numbers].sort((a, b) => a - b)
	const bytes = [1, sorted.length]
	let prev = 0
	for (const num of sorted) {
		const delta = num - prev - 1
		if (delta < 128) bytes.push(delta)
		else {
			bytes.push((delta & 0x7f) | 0x80)
			bytes.push(delta >> 7)
		}
		prev = num
	}
	return encodeBase91(new Uint8Array(bytes))
}

function decodeDelta(bytes) {
	const count = bytes[1]
	const numbers = []
	let prev = 0,
		pos = 2
	for (let i = 0; i < count; i++) {
		let delta = bytes[pos++]
		if (delta >= 128) delta = (delta & 0x7f) | (bytes[pos++] << 7)
		prev = prev + delta + 1
		numbers.push(prev)
	}
	return numbers
}

function encodePacked(numbers) {
	const sorted = [...numbers].sort((a, b) => a - b)
	const bytes = [2, sorted.length]
	let bits = 0,
		bitsCount = 0
	for (const num of sorted) {
		bits |= (num - 1) << bitsCount
		bitsCount += 9
		while (bitsCount >= 8) {
			bytes.push(bits & 0xff)
			bits >>= 8
			bitsCount -= 8
		}
	}
	if (bitsCount > 0) bytes.push(bits)
	return encodeBase91(new Uint8Array(bytes))
}

function decodePacked(bytes) {
	const count = bytes[1]
	const numbers = []
	let bits = 0,
		bitsCount = 0,
		pos = 2
	for (let i = 0; i < count; i++) {
		while (bitsCount < 9 && pos < bytes.length) {
			bits |= bytes[pos++] << bitsCount
			bitsCount += 8
		}
		numbers.push((bits & 0x1ff) + 1)
		bits >>= 9
		bitsCount -= 9
	}
	return numbers
}

function serialize(numbers) {
	const unique = [...new Set(numbers)]
	for (const num of unique) {
		if (num < 1 || num > 300) throw new Error('Число вне диапазона: ' + num)
	}
	const results = [
		encodeBitmap(unique),
		encodeDelta(unique),
		encodePacked(unique),
	]
	return results.reduce((best, curr) =>
		curr.length < best.length ? curr : best,
	)
}

function deserialize(str) {
	const bytes = decodeBase91(str)
	if (bytes.length === 0) return []
	const marker = bytes[0]
	if (marker === 0) return decodeBitmap(bytes)
	if (marker === 1) return decodeDelta(bytes)
	if (marker === 2) return decodePacked(bytes)
	throw new Error('Неизвестный формат')
}

function simpleSerialize(numbers) {
	return [...new Set(numbers)].sort((a, b) => a - b).join(',')
}

function generateRandom(count) {
	const set = new Set()
	while (set.size < Math.min(count, 300))
		set.add(Math.floor(Math.random() * 300) + 1)
	return Array.from(set)
}

function test(name, numbers) {
	const unique = [...new Set(numbers)]
	const simple = simpleSerialize(numbers)
	const compact = serialize(numbers)
	const ratio = simple.length / compact.length
	const restored = deserialize(compact)
	const ok =
		JSON.stringify([...unique].sort((a, b) => a - b)) ===
		JSON.stringify(restored.sort((a, b) => a - b))
	return {
		name,
		n: unique.length,
		simple: simple.length,
		compact: compact.length,
		ratio,
		ok,
	}
}

function runAllTests() {
	const tests = [
		test('5 чисел', [1, 2, 3, 4, 5]),
		test('10 чисел', [1, 50, 100, 150, 200, 250, 300, 25, 75, 125]),
		test('50 случайных', generateRandom(50)),
		test('100 случайных', generateRandom(100)),
		test('500 случайных', generateRandom(500)),
		test('1000 случайных', generateRandom(1000)),
		test(
			'1-9',
			Array.from({length: 9}, (_, i) => i + 1),
		),
		test(
			'10-99',
			Array.from({length: 90}, (_, i) => i + 10),
		),
		test(
			'100-300',
			Array.from({length: 201}, (_, i) => i + 100),
		),
		test(
			'1-300',
			Array.from({length: 300}, (_, i) => i + 1),
		),
		test(
			'по 3 каждого',
			Array.from({length: 300}, (_, i) => i + 1),
		),
	]

	for (const t of tests) {
		console.log(
			t.name +
				': ' +
				t.simple +
				' -> ' +
				t.compact +
				' (' +
				t.ratio.toFixed(1) +
				'x)',
		)
	}
}

if (typeof module !== 'undefined' && module.exports) {
	module.exports = {serialize, deserialize}
}

runAllTests()
