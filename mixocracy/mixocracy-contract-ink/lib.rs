#![cfg_attr(not(feature = "std"), no_std, no_main)]
#![allow(non_snake_case)]

#[ink::contract]
pub mod mixocracy {
    use ink::prelude::{string::String, vec::Vec};
    use ink::primitives::U256;
    use ink::storage::Mapping;

    pub type SongId = U256;
    pub type VoteCount = U256;

    #[ink(storage)]
    pub struct Mixocracy {
        owner: Address,
        is_dj: Mapping<Address, bool>,
        song_count: Mapping<Address, SongId>,
        songs: Mapping<(Address, SongId), Vec<u8>>,
        song_removed: Mapping<(Address, SongId), bool>,
        votes: Mapping<(Address, SongId), VoteCount>,
        has_voted: Mapping<(Address, Address, SongId), bool>,
        set_active: Mapping<Address, bool>,
        set_start_time: Mapping<Address, u64>,
        set_end_time: Mapping<Address, u64>,
        metadata: Mapping<Address, Vec<u8>>,
        active_djs: Vec<Address>,
        all_djs: Vec<Address>,
    }

    impl Mixocracy {
        #[ink(constructor)]
        pub fn new() -> Self {
            let caller = Self::env().caller();
            Self {
                owner: caller,
                is_dj: Default::default(),
                song_count: Default::default(),
                songs: Default::default(),
                song_removed: Default::default(),
                votes: Default::default(),
                has_voted: Default::default(),
                set_active: Default::default(),
                set_start_time: Default::default(),
                set_end_time: Default::default(),
                metadata: Default::default(),
                active_djs: Vec::new(),
                all_djs: Vec::new(),
            }
        }

        fn ensure_owner(&self) {
            assert_eq!(Self::env().caller(), self.owner, "NOT_OWNER");
        }

        fn ensure_dj(&self, who: Address) {
            assert!(self.is_dj.get(who).unwrap_or(false), "NOT_DJ");
        }

        fn ensure_authorized_dj_or_owner(&self, dj: Address) {
            let caller = Self::env().caller();
            assert!(caller == dj || caller == self.owner, "UNAUTHORIZED");
        }

        fn song_exists(&self, dj: Address, song_id: SongId) -> bool {
            self.songs.get((dj, song_id)).is_some()
        }

        fn is_active(&self, dj: Address) -> bool {
            self.set_active.get(dj).unwrap_or(false)
        }

        fn remove_from_active(&mut self, dj: Address) {
            if let Some(idx) = self.active_djs.iter().position(|a| *a == dj) {
                self.active_djs.swap_remove(idx);
            }
        }

        fn add_to_all_djs_if_new(&mut self, dj: Address, was_registered: bool) {
            if !was_registered {
                self.all_djs.push(dj);
            }
        }

        fn next_id(current: SongId) -> SongId {
            current.saturating_add(SongId::from(1u8))
        }

        fn decrement_vote(current: VoteCount) -> VoteCount {
            if current > VoteCount::from(0u8) {
                current.saturating_sub(VoteCount::from(1u8))
            } else {
                current
            }
        }

        fn clamp_to_usize(value: SongId) -> usize {
            let max = SongId::from(usize::MAX as u128);
            let capped = if value > max { max } else { value };
            capped.as_usize()
        }
    }

    impl Mixocracy {
        #[ink(message)]
        pub fn registerDj(&mut self, dj: Address) {
            self.ensure_owner();
            let already_registered = self.is_dj.get(dj).unwrap_or(false);
            self.add_to_all_djs_if_new(dj, already_registered);
            self.is_dj.insert(dj, &true);
        }

        #[ink(message)]
        pub fn removeDj(&mut self, dj: Address) {
            self.ensure_owner();
            self.is_dj.insert(dj, &false);
        }

        #[ink(message)]
        pub fn isDj(&self, dj: Address) -> bool {
            self.is_dj.get(dj).unwrap_or(false)
        }

        #[ink(message)]
        pub fn addSong(&mut self, song_name: String) -> SongId {
            let caller = Self::env().caller();
            self.ensure_dj(caller);
            let bytes = song_name.into_bytes();
            assert!(!bytes.is_empty(), "EMPTY_SONG_NAME");
            assert!(bytes.len() <= 256, "SONG_NAME_TOO_LONG");

            let song_id = self.song_count.get(caller).unwrap_or_default();
            self.songs.insert((caller, song_id), &bytes);
            self.song_count.insert(caller, &Self::next_id(song_id));
            song_id
        }

        #[ink(message)]
        pub fn suggestSong(&mut self, dj: Address, song_name: String) -> SongId {
            assert!(self.is_dj.get(dj).unwrap_or(false), "TARGET_NOT_DJ");
            assert!(self.is_active(dj), "DJ_NOT_ACTIVE");
            let bytes = song_name.into_bytes();
            assert!(!bytes.is_empty(), "EMPTY_SONG_NAME");
            assert!(bytes.len() <= 256, "SONG_NAME_TOO_LONG");

            let song_id = self.song_count.get(dj).unwrap_or_default();
            self.songs.insert((dj, song_id), &bytes);
            self.song_count.insert(dj, &Self::next_id(song_id));
            song_id
        }

        #[ink(message)]
        pub fn removeSong(&mut self, song_id: SongId) {
            let caller = Self::env().caller();
            self.ensure_dj(caller);
            assert!(self.song_exists(caller, song_id), "SONG_NOT_FOUND");
            self.song_removed.insert((caller, song_id), &true);
        }

        #[ink(message)]
        pub fn removeSongUniversal(&mut self, dj: Address, song_id: SongId) {
            let caller = Self::env().caller();
            self.ensure_dj(caller);
            self.ensure_dj(dj);
            assert!(self.song_exists(dj, song_id), "SONG_NOT_FOUND");
            self.song_removed.insert((dj, song_id), &true);
        }

        #[ink(message)]
        pub fn isSongRemoved(&self, dj: Address, song_id: SongId) -> bool {
            self.song_removed.get((dj, song_id)).unwrap_or(false)
        }

        #[ink(message)]
        pub fn getSong(&self, dj: Address, song_id: SongId) -> String {
            let data = self.songs.get((dj, song_id)).unwrap_or_default();
            String::from_utf8_lossy(&data).into_owned()
        }

        #[ink(message)]
        pub fn getSongCount(&self, dj: Address) -> SongId {
            self.song_count.get(dj).unwrap_or_default()
        }

        #[ink(message)]
        pub fn vote(&mut self, dj: Address, song_id: SongId) {
            let voter = Self::env().caller();
            assert!(self.is_active(dj), "SET_NOT_ACTIVE");
            assert!(self.song_exists(dj, song_id), "SONG_NOT_FOUND");
            assert!(!self.isSongRemoved(dj, song_id), "SONG_REMOVED");
            let vote_key = (voter, dj, song_id);
            assert!(!self.has_voted.get(vote_key).unwrap_or(false), "ALREADY_VOTED");

            self.has_voted.insert(vote_key, &true);
            let current = self.votes.get((dj, song_id)).unwrap_or_default();
            self.votes
                .insert((dj, song_id), &current.saturating_add(VoteCount::from(1u8)));
        }

        #[ink(message)]
        pub fn unvote(&mut self, dj: Address, song_id: SongId) {
            let voter = Self::env().caller();
            assert!(self.is_active(dj), "SET_NOT_ACTIVE");
            assert!(self.song_exists(dj, song_id), "SONG_NOT_FOUND");
            let vote_key = (voter, dj, song_id);
            assert!(self.has_voted.get(vote_key).unwrap_or(false), "NOT_VOTED");

            self.has_voted.insert(vote_key, &false);
            let current = self.votes.get((dj, song_id)).unwrap_or_default();
            self.votes.insert((dj, song_id), &Self::decrement_vote(current));
        }

        #[ink(message)]
        pub fn getVotes(&self, dj: Address, song_id: SongId) -> VoteCount {
            self.votes.get((dj, song_id)).unwrap_or_default()
        }

        #[ink(message)]
        pub fn hasVoted(&self, voter: Address, dj: Address, song_id: SongId) -> bool {
            self.has_voted.get((voter, dj, song_id)).unwrap_or(false)
        }

        #[ink(message)]
        pub fn clearVotes(&mut self, dj: Address, song_id: SongId) {
            self.ensure_owner();
            self.votes.insert((dj, song_id), &VoteCount::from(0u8));
        }

        #[ink(message)]
        pub fn startSet(&mut self, dj: Address) {
            self.ensure_authorized_dj_or_owner(dj);
            self.ensure_dj(dj);
            assert!(!self.is_active(dj), "SET_ALREADY_ACTIVE");

            self.set_active.insert(dj, &true);
            self.set_start_time.insert(dj, &Self::env().block_timestamp());
            self.active_djs.push(dj);
        }

        #[ink(message)]
        pub fn stopSet(&mut self, dj: Address) {
            self.ensure_authorized_dj_or_owner(dj);
            assert!(self.is_active(dj), "SET_NOT_ACTIVE");

            self.set_active.insert(dj, &false);
            self.set_end_time.insert(dj, &Self::env().block_timestamp());
            self.remove_from_active(dj);
        }

        #[ink(message)]
        pub fn isSetActive(&self, dj: Address) -> bool {
            self.is_active(dj)
        }

        #[ink(message)]
        pub fn getActiveDjs(&self) -> Vec<Address> {
            self.active_djs.clone()
        }

        #[ink(message)]
        pub fn getAllDjs(&self) -> Vec<Address> {
            self.all_djs.clone()
        }

        #[ink(message)]
        pub fn setDjMetadata(&mut self, dj: Address, metadata: String) {
            self.ensure_authorized_dj_or_owner(dj);
            self.ensure_dj(dj);
            let bytes = metadata.into_bytes();
            assert!(bytes.len() <= 512, "METADATA_TOO_LONG");
            self.metadata.insert(dj, &bytes);
        }

        #[ink(message)]
        pub fn getDjMetadata(&self, dj: Address) -> String {
            let data = self.metadata.get(dj).unwrap_or_default();
            String::from_utf8_lossy(&data).into_owned()
        }

        #[ink(message)]
        pub fn getDjInfo(&self, dj: Address) -> (bool, bool, U256, SongId, String) {
            let registered = self.is_dj.get(dj).unwrap_or(false);
            let active = self.is_active(dj);
            let start_time = U256::from(self.set_start_time.get(dj).unwrap_or(0));
            let song_count = self.song_count.get(dj).unwrap_or_default();
            let metadata = self.getDjMetadata(dj);
            (registered, active, start_time, song_count, metadata)
        }

        #[ink(message)]
        pub fn getDjInfoExtended(&self, dj: Address) -> (bool, bool, U256, U256, SongId, String) {
            let registered = self.is_dj.get(dj).unwrap_or(false);
            let active = self.is_active(dj);
            let start_time = U256::from(self.set_start_time.get(dj).unwrap_or(0));
            let end_time = U256::from(self.set_end_time.get(dj).unwrap_or(0));
            let song_count = self.song_count.get(dj).unwrap_or_default();
            let metadata = self.getDjMetadata(dj);
            (registered, active, start_time, end_time, song_count, metadata)
        }

        #[ink(message)]
        pub fn getAllSongsWithVotes(&self, dj: Address) -> Vec<(SongId, String, VoteCount)> {
            let total = self.song_count.get(dj).unwrap_or_default();
            let total_usize = Self::clamp_to_usize(total);
            let mut songs = Vec::new();
            for id in 0..total_usize {
                let song_id = SongId::from(id as u128);
                if self.isSongRemoved(dj, song_id) {
                    continue;
                }
                if self.song_exists(dj, song_id) {
                    let name = self.getSong(dj, song_id);
                    let votes = self.getVotes(dj, song_id);
                    songs.push((song_id, name, votes));
                }
            }
            songs
        }
    }
}
