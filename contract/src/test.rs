extern crate std;

use super::*;
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use soroban_sdk::{
    testutils::{Address as _, IssuerFlags, Ledger, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    vec, IntoVal,
};
use std::vec::Vec as StdVec;

const START: u64 = 1_000_000;
const PRICE: i128 = 10;
const EACH: i128 = 5_000;

struct Home {
    env: Env,
    id: Address,
    house: u32,
    token: Address,
    seller: Address,
    payers: StdVec<Address>,
    phones: StdVec<SigningKey>,
}

fn phone(n: u8) -> SigningKey {
    SigningKey::from_bytes(&[n + 1; 32].into()).unwrap()
}

fn public(env: &Env, k: &SigningKey) -> BytesN<65> {
    let point = k.verifying_key().to_encoded_point(false);
    BytesN::from_array(env, point.as_bytes().try_into().unwrap())
}

fn mask(f: impl Fn(u32) -> bool) -> u64 {
    (0..MINUTES).filter(|m| f(*m)).fold(0, |a, m| a | 1 << m)
}

impl Home {
    fn new(rooms: u8, price: i128, hours: u32, wait: u32) -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(START);
        let id = env.register(Lumenhour, ());
        let asset = env.register_stellar_asset_contract_v2(Address::generate(&env));
        asset.issuer().set_flag(IssuerFlags::RevocableFlag);
        let token = asset.address();
        let seller = Address::generate(&env);
        let payers: StdVec<_> = (0..rooms).map(|_| Address::generate(&env)).collect();
        let phones: StdVec<_> = (0..rooms).map(phone).collect();
        let each = if price == 0 { 0 } else { EACH };
        let mut list = Vec::new(&env);
        for (payer, p) in payers.iter().zip(&phones) {
            StellarAssetClient::new(&env, &token).mint(payer, &EACH);
            list.push_back(NewRoom { payer: payer.clone(), phone: public(&env, p), amount: each });
        }
        let house = 7;
        LumenhourClient::new(&env, &id)
            .open(&house, &seller, &token, &price, &60, &START, &hours, &wait, &list);
        Home { env, id, house, token, seller, payers, phones }
    }
    fn c(&self) -> LumenhourClient<'_> {
        LumenhourClient::new(&self.env, &self.id)
    }
    fn balance(&self, a: &Address) -> i128 {
        TokenClient::new(&self.env, &self.token).balance(a)
    }
    fn end_of(&self, hour: u32) {
        self.env.ledger().set_timestamp(START + (hour as u64 + 1) * 3600);
    }
    fn sign(&self, key: u8, house: u32, hour: u32, room: u32, seen: u64, lit: u64) -> Report {
        let digest = self.env.crypto().sha256(&self.c().message(&house, &hour, &room, &seen, &lit));
        let sig: Signature = self.phones[key as usize].sign_prehash(&digest.to_array()).unwrap();
        let sig = sig.normalize_s().unwrap_or(sig);
        Report { room, seen, lit, sig: BytesN::from_array(&self.env, &sig.to_bytes().into()) }
    }
    fn say(&self, hour: u32, room: u32, seen: u64, lit: u64) -> Report {
        self.sign(room as u8, self.house, hour, room, seen, lit)
    }
    /// All phones awake all hour and seeing the same thing.
    fn all(&self, hour: u32, lit: u64) -> Vec<Report> {
        let mut v = Vec::new(&self.env);
        for r in 0..self.phones.len() as u32 {
            v.push_back(self.say(hour, r, FULL, lit));
        }
        v
    }
    fn money_is_all_there(&self) {
        let h = self.c().house(&self.house);
        let owed: i128 = h.rooms.iter().map(|r| r.left).sum::<i128>() + h.owed;
        assert_eq!(self.balance(&self.id), owed);
    }
}

macro_rules! refused {
    ($call:expr, $err:expr) => {
        assert_eq!($call.err().unwrap().unwrap(), $err.into())
    };
}

#[test]
fn pays_for_lit_minutes_only() {
    let t = Home::new(5, PRICE, 24, 0);
    t.end_of(0);
    let hour = t.c().close(&t.house, &t.all(0, mask(|m| m < 20 || m >= 37)));
    assert_eq!(hour.lit.count_ones(), 43);
    assert_eq!(hour.sure, FULL);
    assert_eq!(hour.paid, 43 * PRICE * 5);
    assert_eq!(t.balance(&t.seller), 43 * PRICE * 5);
    assert_eq!(t.c().house(&t.house).rooms.get(0).unwrap().left, EACH - 43 * PRICE);
    assert_eq!(t.c().hour(&t.house, &0), Some(hour));
    t.money_is_all_there();
}

#[test]
fn one_phone_never_decides() {
    let t = Home::new(5, PRICE, 24, 0);
    t.end_of(0);
    let mut said = t.all(0, FULL);
    said.set(3, t.say(0, 3, FULL, 0));
    assert_eq!(t.c().close(&t.house, &said).lit, FULL);

    // Alone and awake, a phone still changes nothing: the house stays lit.
    t.end_of(1);
    let hour = t.c().close(&t.house, &vec![&t.env, t.say(1, 0, FULL, 0)]);
    assert_eq!((hour.lit, hour.sure, hour.phones), (FULL, 0, 1));
}

/// A limit, not a wish: when the other phones are silent, two that agree are enough.
#[test]
fn two_phones_decide_when_the_others_are_silent() {
    let t = Home::new(5, PRICE, 24, 0);
    t.end_of(0);
    let hour = t.c().close(&t.house, &vec![&t.env, t.say(0, 0, FULL, FULL), t.say(0, 1, FULL, FULL)]);
    assert_eq!((hour.lit, hour.sure, hour.phones), (FULL, FULL, 2));
}

/// Without any report the last state is paid again. That is why the site always sets a waiting time.
#[test]
fn an_hour_without_any_phone_repeats_the_last_state() {
    let t = Home::new(3, PRICE, 24, 3600);
    t.end_of(0);
    t.c().close(&t.house, &t.all(0, mask(|m| m >= 30)));
    t.end_of(1);
    refused!(t.c().try_close(&t.house, &Vec::new(&t.env)), Error::StillWaiting);
    t.env.ledger().set_timestamp(START + 3 * 3600);
    let hour = t.c().close(&t.house, &Vec::new(&t.env));
    assert_eq!((hour.lit, hour.sure, hour.phones), (FULL, 0, 0));
}

#[test]
fn two_against_two_changes_nothing() {
    let t = Home::new(4, PRICE, 24, 0);
    t.end_of(0);
    let on = mask(|m| m < 30);
    let hour = t.c().close(&t.house, &vec![
        &t.env, t.say(0, 0, FULL, on), t.say(0, 1, FULL, on), t.say(0, 2, FULL, FULL), t.say(0, 3, FULL, FULL),
    ]);
    assert_eq!((hour.lit, hour.sure), (FULL, on));
}

#[test]
fn a_house_starts_dark() {
    let t = Home::new(3, PRICE, 24, 0);
    t.end_of(0);
    let hour = t.c().close(&t.house, &Vec::new(&t.env));
    assert_eq!((hour.lit, hour.paid), (0, 0));
}

#[test]
fn phones_that_run_flat_do_not_turn_the_light_back_on() {
    let t = Home::new(5, PRICE, 24, 0);
    t.end_of(0);
    let mut said = Vec::new(&t.env);
    for r in 0..5 {
        said.push_back(t.say(0, r, mask(|m| m < 25 + r), mask(|m| m < 20)));
    }
    assert_eq!(t.c().close(&t.house, &said).lit.count_ones(), 20);
    t.end_of(1);
    let mut said = Vec::new(&t.env);
    for r in 0..5 {
        let awake = mask(|m| m >= 12);
        said.push_back(t.say(1, r, awake, awake));
    }
    assert_eq!(t.c().close(&t.house, &said).lit.count_ones(), 48);
}

#[test]
fn waits_for_late_phones_then_goes_on_without_them() {
    let t = Home::new(3, PRICE, 24, 600);
    t.end_of(0);
    assert!(t.c().report(&t.house, &0, &t.say(0, 0, FULL, FULL)));
    assert!(t.c().report(&t.house, &0, &t.say(0, 1, FULL, FULL)));
    let none = Vec::new(&t.env);
    refused!(t.c().try_close(&t.house, &none), Error::StillWaiting);
    t.env.ledger().set_timestamp(START + 3600 + 599);
    refused!(t.c().try_close(&t.house, &none), Error::StillWaiting);
    t.env.ledger().set_timestamp(START + 3600 + 600);
    assert_eq!(t.c().close(&t.house, &none).phones, 2);
}

#[test]
fn does_not_wait_when_everyone_has_spoken() {
    let t = Home::new(3, PRICE, 24, 600);
    t.end_of(0);
    assert_eq!(t.c().close(&t.house, &t.all(0, FULL)).phones, 3);
}

#[test]
fn the_first_report_stays() {
    let t = Home::new(3, PRICE, 24, 0);
    t.end_of(0);
    assert!(t.c().report(&t.house, &0, &t.say(0, 0, FULL, FULL)));
    assert!(!t.c().report(&t.house, &0, &t.say(0, 0, FULL, 0)));
    assert_eq!(t.c().said(&t.house, &0, &0), Some((FULL, FULL)));
}

#[test]
fn a_phone_counts_once_in_one_call() {
    let t = Home::new(3, PRICE, 24, 0);
    t.end_of(0);
    let r = t.say(0, 0, FULL, FULL);
    let hour = t.c().close(&t.house, &vec![&t.env, r.clone(), r]);
    assert_eq!((hour.phones, hour.lit), (1, 0));
}

#[test]
fn refuses_every_report_the_phone_did_not_sign() {
    let t = Home::new(3, PRICE, 24, 0);
    t.end_of(1);
    let good = t.say(0, 0, FULL, FULL);
    let forged = t.sign(1, t.house, 0, 0, FULL, 0);
    let edited = Report { lit: 0, ..good.clone() };
    let moved = Report { room: 1, ..good.clone() };
    let other_house = t.sign(0, t.house + 1, 0, 0, FULL, FULL);
    for bad in [forged, edited, moved, other_house] {
        assert!(t.c().try_report(&t.house, &0, &bad).is_err());
    }
    assert!(t.c().try_report(&t.house, &1, &good).is_err(), "a report for another hour");
    assert!(t.c().report(&t.house, &0, &good), "control: the honest one is taken");
}

#[test]
fn refuses_reports_at_the_wrong_time_or_with_impossible_minutes() {
    let t = Home::new(3, PRICE, 2, 0);
    let none = Vec::new(&t.env);
    refused!(t.c().try_report(&t.house, &0, &t.say(0, 0, FULL, FULL)), Error::HourNotOver);
    refused!(t.c().try_close(&t.house, &none), Error::HourNotOver);
    t.env.ledger().set_timestamp(START + 3599);
    refused!(t.c().try_close(&t.house, &none), Error::HourNotOver);
    t.end_of(0);
    refused!(t.c().try_report(&t.house, &0, &t.say(0, 0, 1 << 60, 0)), Error::BadMask);
    refused!(t.c().try_report(&t.house, &0, &t.say(0, 0, 1, 3)), Error::BadMask);
    let lost = Report { room: 9, ..t.say(0, 0, FULL, FULL) };
    refused!(t.c().try_report(&t.house, &0, &lost), Error::NoRoom);
    t.c().close(&t.house, &none);
    refused!(t.c().try_report(&t.house, &0, &t.say(0, 0, FULL, FULL)), Error::HourClosed);
    t.end_of(5);
    refused!(t.c().try_report(&t.house, &2, &t.say(2, 0, FULL, FULL)), Error::HouseEnded);
    t.c().close(&t.house, &none);
    refused!(t.c().try_close(&t.house, &none), Error::HouseEnded);
    refused!(t.c().try_house(&9), Error::NoHouse);
}

#[test]
fn the_last_hour_gives_the_rest_back() {
    let t = Home::new(3, PRICE, 1, 0);
    t.end_of(0);
    t.c().close(&t.house, &t.all(0, mask(|m| m < 41)));
    assert_eq!(t.balance(&t.payers[0]), EACH - 41 * PRICE);
    assert_eq!(t.balance(&t.seller), 3 * 41 * PRICE);
    assert_eq!(t.balance(&t.id), 0);
}

#[test]
fn a_room_that_leaves_pays_for_the_running_hour_only() {
    let t = Home::new(4, PRICE, 24, 0);
    t.env.ledger().set_timestamp(START + 100);
    t.c().leave(&t.house, &0);
    refused!(t.c().try_leave(&t.house, &0), Error::RoomGone);
    assert_eq!(t.balance(&t.payers[0]), 0);
    t.end_of(0);
    t.c().close(&t.house, &t.all(0, FULL));
    assert_eq!(t.balance(&t.payers[0]), EACH - 60 * PRICE);
    t.end_of(1);
    refused!(t.c().try_report(&t.house, &1, &t.say(1, 0, FULL, FULL)), Error::RoomGone);
    refused!(t.c().try_top_up(&t.house, &0, &t.payers[1], &5), Error::RoomGone);
    t.money_is_all_there();
}

#[test]
fn a_room_that_left_is_not_charged_while_its_refund_waits() {
    let t = Home::new(4, PRICE, 24, 0);
    let bank = StellarAssetClient::new(&t.env, &t.token);
    bank.set_authorized(&t.payers[0], &false);
    t.c().leave(&t.house, &0);
    t.end_of(0);
    t.c().close(&t.house, &t.all(0, FULL));
    let kept = EACH - 60 * PRICE;
    assert_eq!(t.c().house(&t.house).rooms.get(0).unwrap().left, kept, "the refund could not be delivered");
    t.end_of(1);
    let said = vec![&t.env, t.say(1, 1, FULL, FULL), t.say(1, 2, FULL, FULL), t.say(1, 3, FULL, FULL)];
    assert_eq!(t.c().close(&t.house, &said).paid, 3 * 60 * PRICE);
    bank.set_authorized(&t.payers[0], &true);
    t.c().deliver(&t.house);
    assert_eq!(t.balance(&t.payers[0]), kept);
    t.money_is_all_there();
}

#[test]
fn nobody_waits_for_a_room_that_left() {
    let t = Home::new(4, 0, 24, 600);
    t.c().leave(&t.house, &3);
    t.end_of(0);
    t.c().close(&t.house, &t.all(0, FULL));
    t.end_of(1);
    let said = vec![&t.env, t.say(1, 0, FULL, 0), t.say(1, 1, FULL, 0), t.say(1, 2, FULL, 0)];
    assert_eq!(t.c().close(&t.house, &said).phones, 3);
}

#[test]
fn a_phone_signs_for_one_room_hour_house_and_mask() {
    let t = Home::new(3, PRICE, 24, 0);
    let c = t.c();
    let words = c.message(&1, &2, &3, &4, &4);
    for other in [
        c.message(&9, &2, &3, &4, &4), c.message(&1, &9, &3, &4, &4), c.message(&1, &2, &9, &4, &4),
        c.message(&1, &2, &3, &6, &4), c.message(&1, &2, &3, &4, &0),
    ] {
        assert_ne!(words, other);
    }
}

#[test]
fn leaving_before_the_start_costs_nothing() {
    let t = Home::new(4, PRICE, 24, 0);
    t.env.ledger().set_timestamp(START - 1);
    t.c().leave(&t.house, &0);
    assert_eq!(t.balance(&t.payers[0]), EACH);
}

#[test]
fn the_seller_can_stop_with_the_running_hour() {
    let t = Home::new(3, PRICE, 24, 0);
    t.env.ledger().set_timestamp(START + 3600 + 5);
    t.c().stop(&t.house);
    t.end_of(1);
    t.c().close(&t.house, &t.all(0, FULL));
    assert_eq!(t.balance(&t.payers[0]), 0);
    t.c().close(&t.house, &t.all(1, FULL));
    assert_eq!(t.balance(&t.payers[0]), EACH - 120 * PRICE);
    refused!(t.c().try_close(&t.house, &Vec::new(&t.env)), Error::HouseEnded);
    refused!(t.c().try_top_up(&t.house, &0, &t.payers[1], &5), Error::HouseEnded);
}

#[test]
fn a_room_without_money_stops_speaking_and_never_owes() {
    let t = Home::new(3, 50, 24, 0);
    t.end_of(1);
    t.c().close(&t.house, &t.all(0, FULL));
    StellarAssetClient::new(&t.env, &t.token).mint(&t.payers[2], &1);
    t.c().top_up(&t.house, &2, &t.payers[2], &1);
    let hour = t.c().close(&t.house, &t.all(1, FULL));
    assert_eq!(hour.paid, 2_000 * 3 + 1);
    let h = t.c().house(&t.house);
    assert_eq!((h.hours, h.next), (2, 2), "nobody is left, so the house ends");
    assert_eq!(t.balance(&t.id), 0);
}

#[test]
fn a_free_house_is_a_log() {
    let t = Home::new(3, 0, 24, 0);
    t.end_of(0);
    let hour = t.c().close(&t.house, &t.all(0, mask(|m| m < 7)));
    assert_eq!((hour.lit.count_ones(), hour.paid), (7, 0));
    refused!(t.c().try_top_up(&t.house, &0, &t.payers[0], &5), Error::BadAmount);
}

#[test]
fn an_account_that_cannot_receive_blocks_nobody() {
    let t = Home::new(3, PRICE, 1, 0);
    let bank = StellarAssetClient::new(&t.env, &t.token);
    bank.set_authorized(&t.seller, &false);
    bank.set_authorized(&t.payers[1], &false);
    t.end_of(0);
    t.c().close(&t.house, &t.all(0, FULL));
    assert_eq!(t.balance(&t.payers[0]), EACH - 60 * PRICE);
    let h = t.c().house(&t.house);
    assert_eq!((h.owed, h.rooms.get(1).unwrap().left), (1_800, EACH - 600));
    t.money_is_all_there();
    bank.set_authorized(&t.seller, &true);
    bank.set_authorized(&t.payers[1], &true);
    t.c().deliver(&t.house);
    assert_eq!((t.balance(&t.seller), t.balance(&t.payers[1]), t.balance(&t.id)), (1_800, EACH - 600, 0));
}

#[test]
fn opening_checks_the_terms() {
    let t = Home::new(3, PRICE, 24, 0);
    let c = t.c();
    let rooms = |n: u8, amount: i128| {
        let mut v = Vec::new(&t.env);
        for i in 0..n {
            let payer = Address::generate(&t.env);
            v.push_back(NewRoom { payer, phone: public(&t.env, &phone(i)), amount });
        }
        v
    };
    let open = |price: i128, minute: u32, hours: u32, wait: u32, r: &Vec<NewRoom>| {
        c.try_open(&8, &t.seller, &t.token, &price, &minute, &START, &hours, &wait, r)
    };
    let ok = rooms(3, 0);
    refused!(open(-1, 60, 1, 0, &ok), Error::BadTerms);
    refused!(open(0, 0, 1, 0, &ok), Error::BadTerms);
    refused!(open(0, 61, 1, 0, &ok), Error::BadTerms);
    refused!(open(0, 60, 0, 0, &ok), Error::BadTerms);
    refused!(open(0, 60, MAX_HOURS + 1, 0, &ok), Error::BadTerms);
    refused!(open(0, 60, 1, MAX_WAIT + 1, &ok), Error::BadTerms);
    refused!(open(0, 60, 1, 0, &rooms(2, 0)), Error::TooFewRooms);
    refused!(open(0, 60, 1, 0, &rooms(41, 0)), Error::TooFewRooms);
    refused!(open(1, 60, 1, 0, &rooms(3, 0)), Error::BadAmount);
    refused!(open(0, 60, 1, 0, &rooms(3, 1)), Error::BadAmount);
    let mut twice = ok.clone();
    twice.set(2, ok.get(0).unwrap());
    refused!(open(0, 60, 1, 0, &twice), Error::PhoneTwice);
    let mut own = ok.clone();
    own.set(1, NewRoom { payer: t.seller.clone(), ..ok.get(1).unwrap() });
    refused!(open(0, 60, 1, 0, &own), Error::SellerPays);
    assert_eq!(open(0, 60, 1, 0, &ok), Ok(Ok(())));
    assert_eq!(c.find(&public(&t.env, &phone(2))), Some((8, 2)));
    refused!(open(0, 60, 1, 0, &ok), Error::NumberTaken);
}

/// Leaves out one signer at a time: the seller, then each payer.
#[test]
fn everyone_signs_the_same_list() {
    let t = Home::new(3, PRICE, 24, 0);
    let mut list = Vec::new(&t.env);
    for (i, payer) in t.payers.iter().enumerate() {
        list.push_back(NewRoom { payer: payer.clone(), phone: public(&t.env, &phone(i as u8)), amount: 0 });
    }
    let args = (9u32, &t.seller, &t.token, 0i128, 60u32, START, 1u32, 0u32, &list).into_val(&t.env);
    let invoke = MockAuthInvoke { contract: &t.id, fn_name: "open", args, sub_invokes: &[] };
    let mut signers = std::vec![t.seller.clone()];
    signers.extend(t.payers.iter().cloned());
    for missing in 0..=signers.len() {
        let auths: StdVec<_> = signers.iter().enumerate().filter(|(i, _)| *i != missing)
            .map(|(_, a)| MockAuth { address: a, invoke: &invoke }).collect();
        let r = t.c().mock_auths(&auths)
            .try_open(&9, &t.seller, &t.token, &0, &60, &START, &1, &0, &list);
        assert_eq!(r.is_ok(), missing == signers.len());
    }
    assert!(t.c().mock_auths(&[]).try_stop(&t.house).is_err());
    assert!(t.c().mock_auths(&[]).try_leave(&t.house, &0).is_err());
}
