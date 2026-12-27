#![no_std]
//! Lumenhour: a house pays for light only for the minutes it was on.
//!
//! Every room leaves a phone on its charger. The phone notes, minute by minute, whether it
//! has power, and signs one report an hour. This contract holds the rooms' money, checks the
//! reports, and pays the seller for the lit minutes.
//!
//! One phone never decides. A house changes between lit and dark only when at least two phones
//! are awake and more of them agree than disagree. Otherwise the last known state stands.
//!
//! There is no admin, no upgrade and no fee.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    xdr::ToXdr, Address, Bytes, BytesN, Env, Map, Vec,
};

#[cfg(test)]
mod test;

/// Minutes in an hour, and bits used in every minute mask. Bit 0 is the first minute.
const MINUTES: u32 = 60;
const FULL: u64 = (1 << MINUTES) - 1;
/// Phones that must be awake before the house can change state.
const QUORUM: u32 = 2;
const MIN_ROOMS: u32 = 3;
const MAX_ROOMS: u32 = 40;
/// Longest time a closed hour may wait for late phones, and longest house, in seconds and hours.
const MAX_WAIT: u32 = 24 * 60 * 60;
const MAX_HOURS: u32 = 24 * 366;
/// How long entries stay readable, in ledgers of about five seconds. After that a house or an hour
/// is archived, not lost: anyone can restore it. A report is deleted, but its event tells the same.
/// Whoever writes an entry pays for this time.
const DAY: u32 = 17_280;
const REPORT_TTL: u32 = 7 * DAY;
const RECORD_TTL: u32 = 45 * DAY;
const CODE_TTL: u32 = 120 * DAY;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    NoHouse = 1,
    NoRoom = 2,
    BadTerms = 3,
    TooFewRooms = 4,
    PhoneTwice = 5,
    SellerPays = 6,
    BadAmount = 7,
    HouseEnded = 8,
    HourNotOver = 9,
    HourClosed = 10,
    BadMask = 11,
    StillWaiting = 12,
    RoomGone = 13,
    NumberTaken = 14,
}

/// What a room brings when the house opens.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NewRoom {
    pub payer: Address,
    /// The phone's P-256 public key, uncompressed.
    pub phone: BytesN<65>,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Room {
    pub payer: Address,
    pub phone: BytesN<65>,
    /// Money not spent yet.
    pub left: i128,
    /// First hour this room no longer takes part in.
    pub until: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct House {
    pub seller: Address,
    pub token: Address,
    /// Price of one lit minute for one room.
    pub price: i128,
    /// Length of a minute in seconds: 60 in real homes, 1 in the demo.
    pub minute: u32,
    pub start: u64,
    /// The house ends after this many hours.
    pub hours: u32,
    /// Seconds an ended hour waits for phones that have not reported.
    pub wait: u32,
    /// Next hour to close.
    pub next: u32,
    /// State at the end of the last closed hour.
    pub lit: bool,
    /// Money earned by the seller that could not be delivered yet.
    pub owed: i128,
    pub rooms: Vec<Room>,
}

/// One phone's signed hour. A minute it slept through is absent from `seen`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Report {
    pub room: u32,
    pub seen: u64,
    pub lit: u64,
    pub sig: BytesN<64>,
}

/// A closed hour.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Hour {
    /// Minutes that were paid for.
    pub lit: u64,
    /// Minutes the phones decided. In the others the last state stood.
    pub sure: u64,
    /// Phones that reported.
    pub phones: u32,
    pub paid: i128,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    House(u32),
    Hour(u32, u32),
    Report(u32, u32, u32),
    Phone(BytesN<65>),
}

#[contractevent]
pub struct Opened {
    #[topic]
    pub house: u32,
    pub seller: Address,
    pub rooms: u32,
}

/// A report that was taken, with its signature, so that anyone can work the hour out again.
#[contractevent]
pub struct Reported {
    #[topic]
    pub house: u32,
    #[topic]
    pub hour: u32,
    pub room: u32,
    pub seen: u64,
    pub lit: u64,
    pub sig: BytesN<64>,
}

#[contractevent]
pub struct Closed {
    #[topic]
    pub house: u32,
    #[topic]
    pub hour: u32,
    pub lit: u64,
    pub sure: u64,
    pub phones: u32,
    pub paid: i128,
}

#[contractevent]
pub struct Ended {
    #[topic]
    pub house: u32,
    pub hours: u32,
}

#[contract]
pub struct Lumenhour;

#[contractimpl]
impl Lumenhour {
    /// Whoever deploys the contract pays to keep its code, so that opening a house stays cheap.
    pub fn __constructor(env: Env) {
        env.storage().instance().extend_ttl(CODE_TTL, CODE_TTL);
    }

    /// Opens a house. The seller and every payer sign this one call, and with it the whole room
    /// list, so nobody can add an invented room later.
    ///
    /// `house` is any free number. A counter kept here would make houses that open in the same
    /// moment block each other.
    #[allow(clippy::too_many_arguments)]
    pub fn open(
        env: Env,
        house: u32,
        seller: Address,
        token: Address,
        price: i128,
        minute: u32,
        start: u64,
        hours: u32,
        wait: u32,
        rooms: Vec<NewRoom>,
    ) {
        if env.storage().persistent().has(&Key::House(house)) {
            panic_with_error!(&env, Error::NumberTaken);
        }
        if price < 0 || minute == 0 || minute > 60 || hours == 0 || hours > MAX_HOURS || wait > MAX_WAIT {
            panic_with_error!(&env, Error::BadTerms);
        }
        if rooms.len() < MIN_ROOMS || rooms.len() > MAX_ROOMS {
            panic_with_error!(&env, Error::TooFewRooms);
        }
        seller.require_auth();

        let mut list = Vec::new(&env);
        let mut phones = Map::new(&env);
        let mut purses: Map<Address, i128> = Map::new(&env);
        for (i, r) in rooms.iter().enumerate() {
            if r.payer == seller {
                panic_with_error!(&env, Error::SellerPays);
            }
            // A free house is only a log, so it takes no money. A paid one needs some.
            if (price == 0 && r.amount != 0) || (price > 0 && r.amount <= 0) {
                panic_with_error!(&env, Error::BadAmount);
            }
            if phones.contains_key(r.phone.clone()) {
                panic_with_error!(&env, Error::PhoneTwice);
            }
            phones.set(r.phone.clone(), ());
            purses.set(r.payer.clone(), purses.get(r.payer.clone()).unwrap_or(0) + r.amount);
            let key = Key::Phone(r.phone.clone());
            env.storage().persistent().set(&key, &(house, i as u32));
            env.storage().persistent().extend_ttl(&key, RECORD_TTL, RECORD_TTL);
            list.push_back(Room { payer: r.payer, phone: r.phone, left: r.amount, until: u32::MAX });
        }
        let bank = token::Client::new(&env, &token);
        for (payer, sum) in purses.iter() {
            payer.require_auth();
            if sum > 0 {
                bank.transfer(&payer, &env.current_contract_address(), &sum);
            }
        }

        let count = list.len();
        env.deployer().extend_ttl_for_contract_instance(env.current_contract_address(), RECORD_TTL, RECORD_TTL);
        let h = House {
            seller: seller.clone(), token, price, minute, start, hours, wait,
            next: 0, lit: false, owed: 0, rooms: list,
        };
        save(&env, house, &h);
        Opened { house, seller, rooms: count }.publish(&env);
    }

    /// Stores one phone's report for an hour that is over. Anyone may deliver it, because the
    /// phone signed it. The first valid report stays. Returns false when one was already there.
    pub fn report(env: Env, house: u32, hour: u32, report: Report) -> bool {
        let h = load(&env, house);
        accept(&env, &h, house, hour, &report)
    }

    /// Closes the next hour and pays for it. Anyone may call it once every phone has reported or
    /// the waiting time is over. `reports` are phones' reports for that hour not delivered yet.
    pub fn close(env: Env, house: u32, reports: Vec<Report>) -> Hour {
        let mut h = load(&env, house);
        let n = h.next;
        if n >= h.hours {
            panic_with_error!(&env, Error::HouseEnded);
        }
        let end = hour_end(&h, n);
        let now = env.ledger().timestamp();
        if now < end {
            panic_with_error!(&env, Error::HourNotOver);
        }
        for r in reports.iter() {
            accept(&env, &h, house, n, &r);
        }

        let mut votes = [(0u32, 0u32); MINUTES as usize];
        let (mut heard, mut expected) = (0, 0);
        for (i, room) in h.rooms.iter().enumerate() {
            if !takes_part(&h, &room, n) {
                continue;
            }
            expected += 1;
            let key = Key::Report(house, n, i as u32);
            let said: Option<(u64, u64)> = env.storage().temporary().get(&key);
            if let Some((seen, lit)) = said {
                heard += 1;
                for (m, v) in votes.iter_mut().enumerate() {
                    if seen >> m & 1 == 1 {
                        if lit >> m & 1 == 1 { v.0 += 1 } else { v.1 += 1 }
                    }
                }
            }
        }
        if heard < expected && now < end + h.wait as u64 {
            panic_with_error!(&env, Error::StillWaiting);
        }

        let (mut lit, mut sure) = (0u64, 0u64);
        for (m, (on, off)) in votes.iter().enumerate() {
            if on + off >= QUORUM && on != off {
                h.lit = on > off;
                sure |= 1 << m;
            }
            if h.lit {
                lit |= 1 << m;
            }
        }

        let due = h.price * lit.count_ones() as i128;
        let mut paid = 0;
        for i in 0..h.rooms.len() {
            let mut room = h.rooms.get_unchecked(i);
            if takes_part(&h, &room, n) {
                let share = due.min(room.left);
                room.left -= share;
                paid += share;
                h.rooms.set(i, room);
            }
        }
        h.owed += paid;
        h.next = n + 1;
        // With fewer than two phones left nothing can be decided, so the house ends early.
        let staying = h.rooms.iter().filter(|r| takes_part(&h, r, n + 1)).count() as u32;
        if staying < QUORUM {
            h.hours = h.next;
        }

        let hour = Hour { lit, sure, phones: heard, paid };
        let key = Key::Hour(house, n);
        env.storage().persistent().set(&key, &hour);
        env.storage().persistent().extend_ttl(&key, RECORD_TTL, RECORD_TTL);
        Closed { house, hour: n, lit, sure, phones: heard, paid }.publish(&env);
        if h.next == h.hours {
            Ended { house, hours: h.hours }.publish(&env);
        }
        deliver(&env, &mut h);
        save(&env, house, &h);
        hour
    }

    /// Adds money for one room.
    pub fn top_up(env: Env, house: u32, room: u32, from: Address, amount: i128) {
        from.require_auth();
        let mut h = load(&env, house);
        let mut r = h.rooms.get(room).unwrap_or_else(|| panic_with_error!(&env, Error::NoRoom));
        if h.next >= h.hours {
            panic_with_error!(&env, Error::HouseEnded);
        }
        if r.until != u32::MAX {
            panic_with_error!(&env, Error::RoomGone);
        }
        if h.price == 0 || amount <= 0 {
            panic_with_error!(&env, Error::BadAmount);
        }
        token::Client::new(&env, &h.token).transfer(&from, &env.current_contract_address(), &amount);
        r.left += amount;
        h.rooms.set(room, r);
        save(&env, house, &h);
    }

    /// A room leaves with the hour that is running. Its unspent money goes back when that hour
    /// closes.
    pub fn leave(env: Env, house: u32, room: u32) {
        let mut h = load(&env, house);
        let mut r = h.rooms.get(room).unwrap_or_else(|| panic_with_error!(&env, Error::NoRoom));
        r.payer.require_auth();
        if r.until != u32::MAX {
            panic_with_error!(&env, Error::RoomGone);
        }
        r.until = running_hour_end(&env, &h);
        h.rooms.set(room, r);
        deliver(&env, &mut h);
        save(&env, house, &h);
    }

    /// The seller stops with the hour that is running. All unspent money goes back when that
    /// hour closes.
    pub fn stop(env: Env, house: u32) {
        let mut h = load(&env, house);
        h.seller.require_auth();
        let last = running_hour_end(&env, &h);
        if last < h.hours {
            h.hours = last.max(h.next);
        }
        deliver(&env, &mut h);
        save(&env, house, &h);
    }

    /// Tries again to deliver money that an account could not receive earlier.
    pub fn deliver(env: Env, house: u32) {
        let mut h = load(&env, house);
        deliver(&env, &mut h);
        save(&env, house, &h);
    }

    pub fn house(env: Env, house: u32) -> House {
        load(&env, house)
    }

    pub fn hour(env: Env, house: u32, hour: u32) -> Option<Hour> {
        env.storage().persistent().get(&Key::Hour(house, hour))
    }

    /// The `(seen, lit)` masks a phone reported, while the hour is still kept.
    pub fn said(env: Env, house: u32, hour: u32, room: u32) -> Option<(u64, u64)> {
        env.storage().temporary().get(&Key::Report(house, hour, room))
    }

    /// The last house and room a phone was entered in.
    pub fn find(env: Env, phone: BytesN<65>) -> Option<(u32, u32)> {
        env.storage().persistent().get(&Key::Phone(phone))
    }

    /// The exact bytes a phone signs.
    pub fn message(env: Env, house: u32, hour: u32, room: u32, seen: u64, lit: u64) -> Bytes {
        message(&env, house, hour, room, seen, lit)
    }
}

fn load(env: &Env, id: u32) -> House {
    env.storage()
        .persistent()
        .get(&Key::House(id))
        .unwrap_or_else(|| panic_with_error!(env, Error::NoHouse))
}

fn save(env: &Env, id: u32, house: &House) {
    let key = Key::House(id);
    env.storage().persistent().set(&key, house);
    env.storage().persistent().extend_ttl(&key, RECORD_TTL / 2, RECORD_TTL);
}

fn hour_end(h: &House, hour: u32) -> u64 {
    h.start + (hour as u64 + 1) * (MINUTES * h.minute) as u64
}

/// The number of hours that have begun, which is also the first hour that has not.
fn running_hour_end(env: &Env, h: &House) -> u32 {
    let now = env.ledger().timestamp();
    if now < h.start {
        return 0;
    }
    let begun = (now - h.start) / (MINUTES * h.minute) as u64 + 1;
    begun.min(h.hours as u64) as u32
}

/// Only rooms that still pay may speak. In a free house every room that has not left may.
fn takes_part(h: &House, room: &Room, hour: u32) -> bool {
    hour < room.until && (h.price == 0 || room.left > 0)
}

fn message(env: &Env, house: u32, hour: u32, room: u32, seen: u64, lit: u64) -> Bytes {
    let mut b = Bytes::from_slice(env, b"LUMENHOUR-1");
    b.append(&env.current_contract_address().to_xdr(env));
    b.extend_from_array(&house.to_be_bytes());
    b.extend_from_array(&hour.to_be_bytes());
    b.extend_from_array(&room.to_be_bytes());
    b.extend_from_array(&seen.to_be_bytes());
    b.extend_from_array(&lit.to_be_bytes());
    b
}

fn accept(env: &Env, h: &House, house: u32, hour: u32, r: &Report) -> bool {
    if hour < h.next {
        panic_with_error!(env, Error::HourClosed);
    }
    if hour >= h.hours {
        panic_with_error!(env, Error::HouseEnded);
    }
    if env.ledger().timestamp() < hour_end(h, hour) {
        panic_with_error!(env, Error::HourNotOver);
    }
    if r.seen & !FULL != 0 || r.lit & !r.seen != 0 {
        panic_with_error!(env, Error::BadMask);
    }
    let room = h.rooms.get(r.room).unwrap_or_else(|| panic_with_error!(env, Error::NoRoom));
    if hour >= room.until {
        panic_with_error!(env, Error::RoomGone);
    }
    let digest = env.crypto().sha256(&message(env, house, hour, r.room, r.seen, r.lit));
    env.crypto().secp256r1_verify(&room.phone, &digest, &r.sig);

    let key = Key::Report(house, hour, r.room);
    if env.storage().temporary().has(&key) {
        return false;
    }
    env.storage().temporary().set(&key, &(r.seen, r.lit));
    env.storage().temporary().extend_ttl(&key, REPORT_TTL, REPORT_TTL);
    Reported { house, hour, room: r.room, seen: r.seen, lit: r.lit, sig: r.sig.clone() }.publish(env);
    true
}

/// Pays the seller, and gives money back to rooms that are finished. An account that cannot
/// receive keeps its claim here and never blocks the others.
fn deliver(env: &Env, h: &mut House) {
    let bank = token::Client::new(env, &h.token);
    let me = env.current_contract_address();
    if h.owed > 0 && matches!(bank.try_transfer(&me, &h.seller, &h.owed), Ok(Ok(()))) {
        h.owed = 0;
    }
    let ended = h.next >= h.hours;
    let mut back: Map<Address, i128> = Map::new(env);
    for r in h.rooms.iter() {
        if r.left > 0 && (ended || h.next >= r.until) {
            back.set(r.payer.clone(), back.get(r.payer).unwrap_or(0) + r.left);
        }
    }
    for (payer, sum) in back.iter() {
        if !matches!(bank.try_transfer(&me, &payer, &sum), Ok(Ok(()))) {
            continue;
        }
        for i in 0..h.rooms.len() {
            let mut r = h.rooms.get_unchecked(i);
            if r.payer == payer && (ended || h.next >= r.until) {
                r.left = 0;
                h.rooms.set(i, r);
            }
        }
    }
}
