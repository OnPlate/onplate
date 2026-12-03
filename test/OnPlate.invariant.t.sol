// SPDX-License-Identifier: MIT
pragma solidity ^0.8.37;

import {Test} from "forge-std/Test.sol";
import {BookDeployer} from "../src/BookDeployer.sol";
import {ChunkBatch} from "../src/ChunkBatch.sol";
import {OnPlate} from "../src/OnPlate.sol";
import {OnPlateFactory} from "../src/OnPlateFactory.sol";
import {PlateChunk} from "../src/PlateChunk.sol";
import {PlateDeployer} from "../src/PlateDeployer.sol";

/// Fuzz sale, park, return, and withdraw on one living plate.
/// Handler calls that revert are skipped. The invariants are the audit.
contract PlateHandler is Test {
    OnPlate public plate;
    address public artist;
    address public buyer;
    address public vault;
    address public other;

    constructor(OnPlate plate_, address artist_, address buyer_, address vault_, address other_) {
        plate = plate_;
        artist = artist_;
        buyer = buyer_;
        vault = vault_;
        other = other_;
        vm.deal(artist, 100 ether);
        vm.deal(buyer, 100 ether);
        vm.deal(vault, 100 ether);
        vm.deal(other, 100 ether);
    }

    function list(uint256 ask) external {
        ask = bound(ask, 1, 5 ether);
        vm.prank(plate.title());
        plate.list(ask);
    }

    function cancel() external {
        vm.prank(plate.title());
        plate.cancel();
    }

    function buy() external {
        uint256 cost = plate.listedPrice();
        if (cost == 0) return;
        address seller = plate.title();
        address named = plate.allowedBuyer();
        address who;
        if (named != address(0)) who = named;
        else if (seller == buyer) who = other;
        else who = buyer;
        if (who == seller) return;
        vm.deal(who, cost);
        vm.prank(who);
        plate.buy{value: cost}();
    }

    function park(uint256 pick) external {
        address box = pick % 2 == 0 ? vault : other;
        vm.prank(plate.title());
        plate.setMailbox(box);
    }

    function release() external {
        address box = plate.mailbox();
        if (box == address(0)) return;
        vm.prank(box);
        plate.release();
    }

    function withdrawArtist() external {
        vm.prank(artist);
        plate.withdraw();
    }

    function withdrawBuyer() external {
        vm.prank(buyer);
        plate.withdraw();
    }

    function withdrawOther() external {
        vm.prank(other);
        plate.withdraw();
    }

    function nameBuyer(uint256 pick) external {
        address who;
        if (pick % 3 == 0) who = buyer;
        else if (pick % 3 == 1) who = other;
        else who = address(0);
        vm.prank(plate.title());
        plate.setAllowedBuyer(who);
    }

    function clearBox() external {
        vm.prank(plate.title());
        plate.clearMailbox();
    }
}

contract OnPlateInvariantTest is Test {
    OnPlateFactory internal factory;
    OnPlate internal plate;
    PlateHandler internal handler;
    address internal owner;
    address internal artist;
    address internal buyer;
    address internal vault;
    address internal other;

    function setUp() public {
        owner = makeAddr("owner");
        artist = makeAddr("artist");
        buyer = makeAddr("buyer");
        vault = makeAddr("vault");
        other = makeAddr("other");
        address predicted = vm.computeCreateAddress(owner, vm.getNonce(owner) + 2);
        vm.startPrank(owner);
        PlateDeployer plates = new PlateDeployer(predicted);
        BookDeployer books = new BookDeployer(predicted);
        factory = new OnPlateFactory(300, 700, address(plates), address(books));
        factory.setBatch(address(new ChunkBatch()));
        vm.stopPrank();
        bytes memory payload = hex"010203";
        bytes[] memory inits = new bytes[](1);
        inits[0] = abi.encodePacked(type(PlateChunk).creationCode, abi.encode(payload));
        address helper = factory.batch();
        vm.prank(artist);
        address chunk = ChunkBatch(helper).createPieces(inits)[0];
        address[] memory chunks = new address[](1);
        chunks[0] = chunk;
        bytes memory thumb = _thumb();
        vm.startPrank(artist);
        address book = factory.openBook(1);
        factory.addChunks(book, chunks);
        factory.sealBook(book);
        plate = OnPlate(factory.addPhoto("Inv", "A photograph.", "", keccak256(payload), book, thumb, 300, 0, address(0)));
        vm.stopPrank();
        handler = new PlateHandler(plate, artist, buyer, vault, other);
        targetContract(address(handler));
    }

    function _thumb() internal pure returns (bytes memory t) {
        t = new bytes(32);
        t[0] = 0x89;
        t[1] = 0x50;
        t[2] = 0x4e;
        t[3] = 0x47;
        t[4] = 0x0d;
        t[5] = 0x0a;
        t[6] = 0x1a;
        t[7] = 0x0a;
        t[11] = bytes1(uint8(13));
        t[12] = "I";
        t[13] = "H";
        t[14] = "D";
        t[15] = "R";
        t[19] = bytes1(uint8(48));
        t[23] = bytes1(uint8(48));
        t[24] = bytes1(uint8(8));
    }

    function invariant_accountedMatchesBalance() public view {
        assertEq(plate.accounted(), address(plate).balance);
    }

    function invariant_parkedOwnerIsVault() public view {
        if (plate.mailbox() == address(0)) {
            if (!plate.burned()) assertEq(plate.ownerOf(1), plate.title());
            return;
        }
        assertEq(plate.ownerOf(1), plate.mailbox());
        assertEq(plate.listedPrice(), 0);
    }

    function invariant_titleIsEoa() public view {
        assertEq(plate.title().code.length, 0);
    }

    function invariant_oneTokenUntilBurn() public view {
        if (plate.burned()) {
            assertEq(plate.balanceOf(plate.title()), 0);
            return;
        }
        assertEq(plate.balanceOf(plate.ownerOf(1)), 1);
    }
}
